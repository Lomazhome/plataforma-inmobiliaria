/* LoMaz Home · Recorrido de cada lead y «¿Descartable?» (página seguimiento.html).

   Sin nada de pantalla ni de base de datos: recibe lo que la página ya leyó de Supabase
   (contactos, contacto_actividades, contacto_seguimientos, citas, contacto_intereses,
   msj_conversaciones, msj_mensajes) y arma:
     · evaluar()   → Activo / En riesgo / Descartable / Perdido / Cerrado, con la razón en una frase.
     · recorrido() → la línea de tiempo del lead, de la llegada a hoy, y lo que sigue.
     · filtrar(), porInmueble() → los filtros y la vista «Por inmueble».
   Solo usa datos que existen: si un paso no tiene fecha guardada, sale «sin fecha».
   No cambia nada: la única forma de sacar un lead sigue siendo «Eliminar lead» en Contactos.
   Pruebas: tests/recorrido.test.mjs */
(function (raiz, fabrica) {
  var m = fabrica();
  if (typeof module === "object" && module.exports) module.exports = m;
  else raiz.LomazRecorrido = m;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  // ---------- Reglas de «¿Descartable?» (cambiar aquí si el equipo lo decide) ----------
  var DIAS_DESCARTABLE = 21; // sin señales del cliente desde hace estos días y sin nada pendiente → descartable
  var DIAS_EN_RIESGO = 10;   // sin señales del cliente desde hace estos días → en riesgo
  // Contactos solo muestra leads desde el 17 dic 2026 (arranque de la bandeja). Misma regla aquí.
  var INICIO_CRM = "2026-12-17T05:00:00Z";
  var DIA_MS = 86400000;
  var BOGOTA_MS = -5 * 3600000; // Colombia no tiene horario de verano

  var ETAPAS = [
    { k: "nuevo", n: "Nuevo" }, { k: "contactado", n: "Contactado" }, { k: "cita", n: "Cita" },
    { k: "propuesta", n: "Propuesta" }, { k: "activo", n: "En proceso" }, { k: "oferta", n: "Oferta" },
    { k: "cerrado", n: "Cerrado" }, { k: "perdido", n: "Perdido" }
  ];
  var ETAPA_N = {}; var ORDEN = {};
  ETAPAS.forEach(function (e, i) { ETAPA_N[e.k] = e.n; ORDEN[e.k] = i; });
  // Etapas en las que el cliente ya está en visita o negociación: nunca se sugieren como descartables.
  var AVANZADAS = ["cita", "propuesta", "activo", "oferta"];

  var ESTADOS = {
    activo: { n: "Activo", orden: 1 },
    en_riesgo: { n: "En riesgo", orden: 2 },
    descartable: { n: "Descartable", orden: 3 },
    perdido: { n: "Perdido o eliminado", orden: 4 },
    cerrado: { n: "Cerrado", orden: 5 }
  };
  // Motivos con que Lomi pasa una conversación al equipo (mismos de bandeja.html).
  var MOTIVOS = {
    negociacion: "quiere negociar o hacer una oferta", persona: "pidió hablar con una persona",
    dato_faltante: "pidió un dato que Lomi no tiene", propietario: "es propietario y quiere vender o arrendar",
    visita: "quiere agendar una visita", molesto: "está molesto", otro: "necesita atención del equipo"
  };
  // Anotaciones automáticas que son algo que HIZO el cliente (las escribe el servidor sin usuario).
  var RE_CLIENTE = /^(Volvió a contactarnos|Conversación con ARIA|Preguntó por|También preguntó por|Autorizó|No autorizó)/;

  // ---------- Utilidades ----------
  function t(iso) { var x = iso ? new Date(iso).getTime() : NaN; return isNaN(x) ? null : x; }
  function ymd(iso) { var x = t(iso); return x == null ? "" : new Date(x + BOGOTA_MS).toISOString().slice(0, 10); }
  function hoyYmd(ahora) { return ymd(new Date(ahora).toISOString()); }
  function dias(desde, ahora) { var x = t(desde); return x == null ? null : Math.max(0, Math.floor((ahora - x) / DIA_MS)); }
  function texto(s) { return String(s == null ? "" : s).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim(); }
  function plural(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }
  function hace(n) { return n === 0 ? "hoy" : n === 1 ? "ayer" : "hace " + n + " días"; }
  function fechaTxt(f) {
    if (!f) return "";
    var d = new Date(String(f).length === 10 ? f + "T12:00:00Z" : new Date(t(f) + BOGOTA_MS).toISOString());
    var M = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    return d.getUTCDate() + " " + M[d.getUTCMonth()];
  }
  function etapaNombre(k) { return ETAPA_N[k] || k || ""; }
  function ordenar(arr, clave) { return arr.slice().sort(function (a, b) { return (t(a[clave]) || 0) - (t(b[clave]) || 0); }); }
  // «Pasó de contactado a cita» → {de, a}. Los cambios viejos pueden no tener datos.
  function cambioEtapa(a) {
    var d = a && a.datos;
    if (d && (d.de || d.a)) return { de: d.de || null, a: d.a || null, motivo: d.motivo || null };
    var m = /Pasó de (\w+) a (\w+)/.exec((a && a.texto) || "");
    return m ? { de: m[1], a: m[2], motivo: null } : null;
  }
  function esCambioEtapa(a) { return a && (a.tipo === "etapa" || a.tipo === "cierre" || a.tipo === "perdida") && !!cambioEtapa(a); }
  function eliminado(c) { return c.etapa === "perdido" && /^Descartado/.test(c.motivo_perdida || ""); }

  // Agrupa filas por una columna: {valor: [filas]}.
  function indexar(filas, clave) {
    var r = {};
    (filas || []).forEach(function (f) { var k = f && f[clave]; if (k == null) return; (r[k] || (r[k] = [])).push(f); });
    return r;
  }
  // Junta lo de un contacto a partir de los índices que armó la página.
  function datosDe(c, idx) {
    idx = idx || {};
    var convs = (idx.convs && idx.convs[c.id]) || [];
    var msgs = [];
    convs.forEach(function (v) { msgs = msgs.concat((idx.msgs && idx.msgs[v.id]) || []); });
    return {
      acts: (idx.acts && idx.acts[c.id]) || [], segs: (idx.segs && idx.segs[c.id]) || [],
      citas: (idx.citas && idx.citas[c.id]) || [], intereses: (idx.intereses && idx.intereses[c.id]) || [],
      convs: convs, msgs: msgs
    };
  }

  // ---------- Venta o arriendo ----------
  function negocioProp(p) {
    var o = String((p && (p.tipo_operacion || p.tipo_negocio)) || "").toLowerCase();
    return o.indexOf("arr") === 0 ? "arriendo" : o.indexOf("venta") >= 0 ? "venta" : "";
  }
  // Lo que dice el contacto; si no, el inmueble que le interesa; si no, su tipo (inquilino → arriendo).
  function negocioDe(c, prop) {
    var n = String(c.negocio || "").toLowerCase();
    if (n === "venta" || n === "arriendo" || n === "ambos") return n;
    var p = negocioProp(prop);
    if (p) return p;
    if (c.tipo === "inquilino") return "arriendo";
    if (c.tipo === "comprador") return "venta";
    return "";
  }

  // ---------- Señales del cliente y del equipo ----------
  // Señal del cliente: algo que muestra que la persona sigue ahí.
  function senales(c, d) {
    var cli = [{ at: c.created_at, que: "llegó" }];
    var eq = [], lomi = false;
    (d.msgs || []).forEach(function (m) {
      if (m.direccion === "entrada") cli.push({ at: m.created_at, que: "escribió por WhatsApp" });
      else if (/^equipo:/.test(m.herramienta_usada || "")) eq.push({ at: m.created_at, que: "le escribió por la Bandeja", contacto: true });
      else lomi = true;
    });
    (d.acts || []).forEach(function (a) {
      if (a.tipo === "sistema" && RE_CLIENTE.test(a.texto || "")) cli.push({ at: a.created_at, que: queCliente(a.texto) });
      else if (a.tipo === "cita") cli.push({ at: a.created_at, que: "tuvo cita o visita" });
      else if (esCambioEtapa(a)) {
        var ce = cambioEtapa(a);
        if (AVANZADAS.indexOf(ce.a) >= 0 || ce.a === "cerrado") cli.push({ at: a.created_at, que: "pasó a " + etapaNombre(ce.a).toLowerCase() });
      }
      if (a.usuario_id && !(a.tipo === "sistema" && /^(Llegó por|Migrado desde)/.test(a.texto || ""))) eq.push({ at: a.created_at, que: texto(a.texto) || "anotación", contacto: a.tipo === "whatsapp" || a.tipo === "llamada" });
    });
    (d.citas || []).forEach(function (z) { if (t(z.fecha_hora) != null) cli.push({ at: z.fecha_hora, que: "tuvo cita" }); });
    if (c.consent_at) cli.push({ at: c.consent_at, que: "autorizó sus datos" });
    (d.segs || []).forEach(function (s) { if (s.hecho) eq.push({ at: s.hecho_at, que: "le envió el mensaje del día " + s.dia, contacto: true }); });
    // ¿Alguien le escribió o lo llamó? (el equipo o Lomi)
    var escrito = lomi || eq.some(function (x) { return x.contacto; });
    return { cliente: cli, equipo: eq, escrito: escrito };
  }
  function queCliente(tx) {
    tx = String(tx || "");
    if (/^Volvió/.test(tx)) return "volvió a escribir";
    if (/^Conversación con ARIA/.test(tx)) return "chateó con ARIA en la web";
    if (/^(También )?[Pp]reguntó por/.test(tx)) return "preguntó por un inmueble";
    if (/^No autorizó/.test(tx)) return "le contestó a Lomi";
    return "autorizó sus datos";
  }
  function ultima(lista, ahora) {
    var mejor = null;
    lista.forEach(function (x) { var v = t(x.at); if (v == null || v > ahora) return; if (!mejor || v > t(mejor.at)) mejor = x; });
    return mejor;
  }

  // Lo que queda programado: seguimientos sin hacer, próxima acción y citas futuras.
  function pendientes(c, d, ahora) {
    var hoy = hoyYmd(ahora), r = [];
    (d.segs || []).forEach(function (s) {
      if (s.hecho || s.omitido) return;
      r.push({ fecha: s.fecha, que: "mensaje del día " + s.dia, tipo: "seguimiento", atrasado: s.fecha < hoy });
    });
    if (c.proxima_fecha) r.push({ fecha: c.proxima_fecha, que: texto(c.proxima_accion) || "hacer seguimiento", tipo: "accion", atrasado: c.proxima_fecha < hoy });
    else if (c.proxima_accion) r.push({ fecha: null, que: texto(c.proxima_accion), tipo: "accion", atrasado: false });
    (d.citas || []).forEach(function (z) {
      var v = t(z.fecha_hora);
      if (v != null && v > ahora) r.push({ fecha: ymd(z.fecha_hora), at: z.fecha_hora, que: "cita «" + texto(z.titulo || z.tipo || "sin título") + "»", tipo: "cita", atrasado: false });
    });
    return r.sort(function (a, b) { return (a.fecha || "9999") < (b.fecha || "9999") ? -1 : (a.fecha || "9999") > (b.fecha || "9999") ? 1 : 0; });
  }
  function textoPlan(p) { return p.que + (p.fecha ? (p.atrasado ? " (atrasado desde el " + fechaTxt(p.fecha) + ")" : " el " + fechaTxt(p.fecha)) : ""); }

  // ---------- ¿Descartable? ----------
  function evaluar(c, d, ahora) {
    d = d || {}; ahora = ahora == null ? Date.now() : +ahora;
    var s = senales(c, d), uc = ultima(s.cliente, ahora), ue = ultima(s.equipo, ahora);
    var n = uc ? dias(uc.at, ahora) : null;
    var base = { dias: n, ultimaCliente: uc, ultimaEquipo: ue };
    function r(estado, razon) { base.estado = estado; base.razon = razon; base.nombre = ESTADOS[estado].n; return base; }

    if (c.etapa === "cerrado") return r("cerrado", "Negocio cerrado" + (c.cerrado_at ? " el " + fechaTxt(c.cerrado_at) : "") + ".");
    if (c.etapa === "perdido") {
      var mot = texto(c.motivo_perdida).replace(/^Descartado:\s*/, "");
      return r("perdido", (eliminado(c) ? "Ya se eliminó" : "Se marcó como perdido") + (mot ? ": " + mot : "") + ".");
    }
    var pend = pendientes(c, d, ahora), prox = pend[0] || null, atrasado = pend.filter(function (p) { return p.atrasado; })[0] || null;
    var sufijo = prox ? " Sigue: " + textoPlan(atrasado || prox) + "." : "";
    var sinSenal = n == null ? "Sin fecha de llegada" : (uc.que === "llegó" ? "Llegó " + hace(n) + " y no ha vuelto a dar señales" : "Sin respuesta del cliente " + hace(n));

    if (AVANZADAS.indexOf(c.etapa) >= 0) {
      if (n != null && n >= DIAS_EN_RIESGO) return r("en_riesgo", "Va en " + etapaNombre(c.etapa) + ", pero el cliente no da señales " + hace(n) + (prox ? "." + sufijo : " y no tiene próximo paso."));
      return r("activo", "Va en " + etapaNombre(c.etapa) + "." + (prox ? sufijo : " No tiene próximo paso programado."));
    }
    // Nadie le ha escrito: no se puede descartar a alguien que no hemos contactado.
    if (c.etapa === "nuevo" && !s.escrito) {
      var lleg = dias(c.created_at, ahora) || 0;
      return r(lleg >= DIAS_EN_RIESGO ? "en_riesgo" : "activo", "Nadie le ha escrito todavía (llegó " + hace(lleg) + ").");
    }
    if (n != null && n >= DIAS_DESCARTABLE) {
      if (!prox) return r("descartable", uc.que === "llegó" ? "Llegó " + hace(n) + ", no ha vuelto a dar señales y no tiene seguimiento pendiente." : sinSenal + " y sin seguimiento pendiente.");
      return r("en_riesgo", sinSenal + "; " + (atrasado ? "tiene un seguimiento atrasado: " + textoPlan(atrasado) : "queda un seguimiento: " + textoPlan(prox)) + ".");
    }
    if (n != null && n >= DIAS_EN_RIESGO) return r("en_riesgo", sinSenal + "." + sufijo);
    var ok = uc && uc.que !== "llegó" ? "El cliente " + uc.que + " " + hace(n) + "." : "Llegó " + hace(n || 0) + ".";
    return r("activo", ok + sufijo);
  }

  // ---------- Recorrido (línea de tiempo) ----------
  // ctx: {ahora, usuarios:{id:nombre}, propTitulo(id), fuente(c)}
  function recorrido(c, d, ctx) {
    d = d || {}; ctx = ctx || {};
    var ahora = ctx.ahora == null ? Date.now() : +ctx.ahora;
    var usuarios = ctx.usuarios || {};
    function quien(id) { return id ? ((usuarios[id] || "").trim() || "Alguien del equipo") : ""; }
    var ev = [];
    function add(o) { o.orden = t(o.at); if (o.orden == null) o.orden = o.ordenSin == null ? (t(c.created_at) || 0) + 1 : o.ordenSin; ev.push(o); }

    // 1. Llegada
    var origen = ctx.fuente ? ctx.fuente(c) : (c.canal || c.fuente || "");
    var prop = c.propiedad_id && ctx.propTitulo ? ctx.propTitulo(c.propiedad_id) : "";
    add({ k: "llegada", at: c.created_at, titulo: "Llegó" + (origen ? " por " + origen : ""),
      detalle: [prop ? "Inmueble: " + prop : "", c.mensaje ? "Escribió: «" + texto(c.mensaje).slice(0, 220) + "»" : "",
        c.primer_mensaje ? "Primer mensaje preparado: «" + texto(c.primer_mensaje).slice(0, 160) + "»" : ""].filter(Boolean).join("\n") });

    // 2. Asesor
    var acts = ordenar(d.acts || [], "created_at");
    var cambiosResp = acts.filter(function (a) { return a.tipo === "sistema" && /^Cambió el responsable/.test(a.texto || ""); });
    cambiosResp.forEach(function (a) {
      var nuevo = a.datos && a.datos.a;
      add({ k: "asesor", at: a.created_at, titulo: nuevo ? "Lo asignaron a " + quien(nuevo) : (a.datos ? "Quedó sin asesor" : "Cambió el asesor"), quien: quien(a.usuario_id) });
    });
    if (c.asesor_id && !cambiosResp.length) add({ k: "asesor", at: null, titulo: "Lo lleva " + quien(c.asesor_id), sinFecha: true });

    // 3. Conversación por WhatsApp (Lomi y equipo)
    (d.convs || []).forEach(function (v) {
      var ms = ordenar((d.msgs || []).filter(function (m) { return m.conversacion_id === v.id; }), "created_at");
      var ent = ms.filter(function (m) { return m.direccion === "entrada"; });
      var lomi = ms.filter(function (m) { return m.direccion === "salida" && !/^equipo:/.test(m.herramienta_usada || ""); });
      var eq = ms.filter(function (m) { return m.direccion === "salida" && /^equipo:/.test(m.herramienta_usada || ""); });
      var paso = ms.filter(function (m) { return m.direccion === "salida" && /(^|,)pasar_a_humano(,|$)/.test(m.herramienta_usada || ""); })[0];
      if (ent[0]) add({ k: "cliente", at: ent[0].created_at, titulo: "Empezó a escribir por WhatsApp", detalle: plural(ms.length, "mensaje", "mensajes") + " en total" });
      if (lomi[0]) add({ k: "lomi", at: lomi[0].created_at, titulo: "Lomi le contestó" });
      if (paso) add({ k: "traspaso", at: paso.created_at, titulo: "Lomi lo pasó al equipo", detalle: v.motivo_humano ? "Motivo: " + (MOTIVOS[v.motivo_humano] || v.motivo_humano) : "" });
      else if (v.atendido_por === "humano") add({ k: "traspaso", at: null, ordenSin: lomi[0] ? t(lomi[0].created_at) + 1 : null, titulo: "La conversación está con el equipo", detalle: v.motivo_humano ? "Motivo: " + (MOTIVOS[v.motivo_humano] || v.motivo_humano) : "", sinFecha: true });
      if (eq[0]) add({ k: "equipo", at: eq[0].created_at, titulo: "El equipo le escribió por la Bandeja", quien: quien(String(eq[0].herramienta_usada).slice(7)) });
      var ult = ent[ent.length - 1];
      if (ult && ent.length > 1) add({ k: "cliente", at: ult.created_at, titulo: "Último mensaje del cliente", detalle: texto(ult.contenido).slice(0, 160) });
    });

    // 4. Seguimientos hechos u omitidos
    var hechos = {};
    (d.segs || []).forEach(function (s) {
      if (s.hecho) { hechos[s.dia] = true; add({ k: "seguimiento", at: s.hecho_at, titulo: "Se le envió el mensaje del día " + s.dia, quien: quien(s.hecho_por), sinFecha: !s.hecho_at }); }
      else if (s.omitido) add({ k: "omitido", at: null, ordenSin: t(s.fecha + "T17:00:00Z"), titulo: "Mensaje del día " + s.dia + " omitido", detalle: "Estaba programado para el " + fechaTxt(s.fecha), sinFecha: true });
    });

    // 5. Citas que ya pasaron
    var citas = d.citas || [];
    citas.forEach(function (z) {
      var v = t(z.fecha_hora);
      if (v != null && v <= ahora) add({ k: "cita", at: z.fecha_hora, titulo: "Cita: " + texto(z.titulo || z.tipo || "cita") });
    });

    // 6. Etapas y lo que anotó el equipo
    var huboEtapa = false, huboFin = false;
    acts.forEach(function (a) {
      var tx = texto(a.texto);
      if (esCambioEtapa(a)) {
        var ce = cambioEtapa(a); huboEtapa = true;
        if (ce.a === "cerrado" || ce.a === "perdido") huboFin = true;
        var fin = ce.a === "cerrado" ? "cierre" : ce.a === "perdido" ? "perdida" : "etapa";
        add({ k: fin, at: a.created_at, titulo: ce.a === "cerrado" ? "Negocio cerrado" : ce.a === "perdido" ? "Pasó a perdido" : "Pasó de " + etapaNombre(ce.de) + " a " + etapaNombre(ce.a),
          detalle: ce.motivo ? "Motivo: " + texto(ce.motivo).replace(/^Descartado:\s*/, "Eliminado · ") : "", quien: quien(a.usuario_id) });
        return;
      }
      if (a.tipo === "sistema") {
        if (/^(Llegó por|Migrado desde|Cambió el responsable)/.test(a.texto || "")) return;
        add({ k: RE_CLIENTE.test(a.texto || "") ? "cliente" : "nota", at: a.created_at, titulo: tx.slice(0, 200) });
        return;
      }
      var m = /^Envió mensaje de (?:WhatsApp|seguimiento) \(día (\d+)\)/.exec(tx);
      if (m && hechos[m[1]]) return; // ya sale como seguimiento
      if (a.tipo === "cita" && /^Cita:/.test(tx) && citas.length) return; // ya sale de la agenda
      if (a.tipo === "cierre" && !esCambioEtapa(a)) { add({ k: "nota", at: a.created_at, titulo: "Comentario del cierre", detalle: tx, quien: quien(a.usuario_id) }); return; }
      add({ k: a.tipo === "whatsapp" || a.tipo === "llamada" ? "equipo" : a.tipo === "cita" ? "cita" : "nota", at: a.created_at, titulo: tx.slice(0, 200) || "Anotación", quien: quien(a.usuario_id) });
    });
    if (!huboEtapa && c.etapa && c.etapa !== "nuevo" && c.etapa !== "cerrado" && c.etapa !== "perdido")
      add({ k: "etapa", at: null, titulo: "Está en " + etapaNombre(c.etapa), sinFecha: true });
    if (!huboFin && (c.etapa === "cerrado" || c.etapa === "perdido"))
      add({ k: c.etapa === "cerrado" ? "cierre" : "perdida", at: c.cerrado_at || null, ordenSin: ahora, sinFecha: !c.cerrado_at,
        titulo: c.etapa === "cerrado" ? "Negocio cerrado" : (eliminado(c) ? "Se eliminó el lead" : "Pasó a perdido"),
        detalle: c.etapa === "perdido" && c.motivo_perdida ? "Motivo: " + texto(c.motivo_perdida).replace(/^Descartado:\s*/, "") : "" });
    if (c.etapa === "cerrado" && Number(c.precio_final)) {
      var ul = ev.filter(function (e) { return e.k === "cierre"; }).pop();
      if (ul && !ul.detalle) ul.detalle = "Valor: $" + Math.round(Number(c.precio_final)).toLocaleString("es-CO");
    }

    ev.sort(function (a, b) { return a.orden - b.orden; });
    return {
      eventos: ev,
      siguiente: c.etapa === "cerrado" || c.etapa === "perdido" ? [] : pendientes(c, d, ahora),
      etapa: { actual: c.etapa, nombre: etapaNombre(c.etapa), alcanzada: etapaAlcanzada(c, d) },
      evaluacion: evaluar(c, d, ahora)
    };
  }
  // Etapa más avanzada a la que llegó (un perdido conserva hasta dónde alcanzó a llegar).
  function etapaAlcanzada(c, d) {
    var max = c.etapa === "perdido" ? 0 : (ORDEN[c.etapa] || 0);
    (d.acts || []).forEach(function (a) {
      var ce = esCambioEtapa(a) ? cambioEtapa(a) : null; if (!ce) return;
      [ce.de, ce.a].forEach(function (k) { if (k && k !== "perdido" && ORDEN[k] != null && ORDEN[k] > max) max = ORDEN[k]; });
    });
    if ((d.citas || []).length && max < ORDEN.cita) max = ORDEN.cita;
    return ETAPAS[max].k;
  }

  // ---------- Filtros ----------
  // f: {texto, inmueble ('' | 'ninguno' | id), asesor ('' | 'ninguno' | id), negocio ('' | 'venta' | 'arriendo'),
  //     etapa, fuente, desde, hasta (AAAA-MM-DD), estado ('' | activo | en_riesgo | descartable | perdido | cerrado)}
  // ctx: {evals:{id:eval}, inmueblesDe(c) → [ids], negocio(c), fuente(c), buscable(c) → texto}
  function pasa(c, f, ctx, ignorar) {
    f = f || {}; ctx = ctx || {}; ignorar = ignorar || {};
    if (f.inmueble && !ignorar.inmueble) {
      var ids = (ctx.inmueblesDe ? ctx.inmueblesDe(c) : [c.propiedad_id]).filter(Boolean).map(String);
      if (f.inmueble === "ninguno" ? ids.length : ids.indexOf(String(f.inmueble)) < 0) return false;
    }
    if (f.asesor && (f.asesor === "ninguno" ? !!c.asesor_id : c.asesor_id !== f.asesor)) return false;
    if (f.negocio) { var ng = ctx.negocio ? ctx.negocio(c) : negocioDe(c); if (ng !== f.negocio && ng !== "ambos") return false; }
    if (f.etapa && c.etapa !== f.etapa) return false;
    if (f.fuente && (ctx.fuente ? ctx.fuente(c) : (c.canal || c.fuente)) !== f.fuente) return false;
    var dia = ymd(c.created_at);
    if (f.desde && dia < f.desde) return false;
    if (f.hasta && dia > f.hasta) return false;
    if (f.estado && !ignorar.estado) { var e = ctx.evals && ctx.evals[c.id]; if (!e || e.estado !== f.estado) return false; }
    if (f.texto) {
      var q = sinTildes(f.texto), dig = String(f.texto).replace(/\D/g, "");
      var blob = sinTildes(ctx.buscable ? ctx.buscable(c) : [c.nombre, c.telefono, c.email].join(" "));
      var tel = String(c.telefono || "").replace(/\D/g, "");
      if (blob.indexOf(q) < 0 && !(dig.length >= 4 && tel.indexOf(dig) >= 0)) return false;
    }
    return true;
  }
  function sinTildes(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
  function filtrar(contactos, f, ctx) { return (contactos || []).filter(function (c) { return pasa(c, f, ctx); }); }
  // Cuántos hay en cada estado con los demás filtros puestos (para los números de los botones).
  function conteoEstados(contactos, f, ctx) {
    var r = { total: 0, activo: 0, en_riesgo: 0, descartable: 0, perdido: 0, cerrado: 0 };
    (contactos || []).forEach(function (c) {
      if (!pasa(c, f, ctx, { estado: true })) return;
      var e = ctx && ctx.evals && ctx.evals[c.id]; r.total++; if (e && r[e.estado] != null) r[e.estado]++;
    });
    return r;
  }

  // ---------- Por inmueble ----------
  // Por cada inmueble: cuántos interesados, en qué etapas, en qué estado, última señal y asesor.
  // Los propietarios no cuentan como interesados (su inmueble es el que captamos).
  function porInmueble(contactos, f, ctx) {
    ctx = ctx || {};
    var filas = {}, ahora = ctx.ahora == null ? Date.now() : +ctx.ahora;
    (contactos || []).forEach(function (c) {
      if (c.tipo === "propietario" || !pasa(c, f, ctx, { inmueble: true })) return;
      var ids = (ctx.inmueblesDe ? ctx.inmueblesDe(c) : [c.propiedad_id]).filter(Boolean).map(String);
      if (!ids.length) ids = ["ninguno"];
      var e = ctx.evals && ctx.evals[c.id];
      ids.forEach(function (id) {
        var fl = filas[id] || (filas[id] = { id: id, leads: 0, etapas: {}, estados: { activo: 0, en_riesgo: 0, descartable: 0, perdido: 0, cerrado: 0 }, ultima: null, asesores: {} });
        fl.leads++;
        fl.etapas[c.etapa] = (fl.etapas[c.etapa] || 0) + 1;
        if (e && fl.estados[e.estado] != null) fl.estados[e.estado]++;
        var cand = [e && e.ultimaCliente && e.ultimaCliente.at, e && e.ultimaEquipo && e.ultimaEquipo.at, c.created_at];
        cand.forEach(function (x) { var v = t(x); if (v != null && v <= ahora && (!fl.ultima || v > t(fl.ultima))) fl.ultima = new Date(v).toISOString(); });
        if (c.asesor_id) fl.asesores[c.asesor_id] = (fl.asesores[c.asesor_id] || 0) + 1;
      });
    });
    return Object.keys(filas).map(function (k) { return filas[k]; }).sort(function (a, b) {
      if (a.id === "ninguno") return 1; if (b.id === "ninguno") return -1;
      return b.leads - a.leads || (t(b.ultima) || 0) - (t(a.ultima) || 0);
    });
  }

  return {
    DIAS_DESCARTABLE: DIAS_DESCARTABLE, DIAS_EN_RIESGO: DIAS_EN_RIESGO, INICIO_CRM: INICIO_CRM,
    ETAPAS: ETAPAS, AVANZADAS: AVANZADAS, ESTADOS: ESTADOS, MOTIVOS: MOTIVOS,
    evaluar: evaluar, recorrido: recorrido, senales: senales, pendientes: pendientes, etapaAlcanzada: etapaAlcanzada,
    negocioDe: negocioDe, negocioProp: negocioProp, filtrar: filtrar, conteoEstados: conteoEstados, porInmueble: porInmueble,
    indexar: indexar, datosDe: datosDe, ymd: ymd, fechaTxt: fechaTxt, etapaNombre: etapaNombre, texto: texto
  };
});
