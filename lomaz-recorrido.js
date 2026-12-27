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
      if (a.usuario_id && !(a.tipo === "sistema" && /^(Llegó por|Migrado desde)/.test(a.texto || ""))) eq.push({ at: a.created_at, que: texto(a.texto) || "anotación", contacto: (a.tipo === "whatsapp" || a.tipo === "llamada") && !esIntento(a) });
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


  // ---------- Línea del lead: en qué va (Salomón, 22 dic 2026) ----------
  // Siete pasos fijos, del que llega al que cierra. Cada página la pinta igual (Contactos y
  // Seguimiento) para que Angélica vea de un vistazo si Lomi ya le pasó el lead al asesor y por qué
  // está donde está. Solo usa lo que quedó guardado: avisos del historial (datos.aviso), mensajes de
  // WhatsApp, seguimientos, citas y la etapa del contacto.
  var PASOS = [
    { k: "llego", n: "Llegó" }, { k: "lomi", n: "Lomi le escribió" }, { k: "cliente", n: "Cliente contestó" },
    { k: "asesor", n: "Pasó al asesor" }, { k: "contacto", n: "Asesor le escribió" }, { k: "cita", n: "Cita" }, { k: "cierre", n: "Cierre" }
  ];
  // Grupos para contar de un vistazo en qué va cada lead.
  var EN_QUE_VA = {
    sin_lomi: "Lomi no le ha escrito", esperando: "Esperando al cliente", sin_respuesta: "Sin respuesta",
    con_lomi: "Hablando con Lomi", con_asesor: "Asesor sin escribirle", sin_cita: "Sin cita",
    con_cita: "Con cita", cerrado: "Cerrado", descartado: "Descartado"
  };
  // Cómo se nombra a cada quien en la línea (primer nombre; Angélica firma así, no «Maria»).
  var NOMBRE_CORTO = { "49002dcd-76db-428e-b379-d510b522b984": "Angélica" };
  var ENTREGA = { entregado: "le llegó", leido: "lo leyó", no_llego: "no le llegó" };
  // Abrir WhatsApp, el teléfono o el correo desde un botón no prueba que se le haya escrito
  // (Salomón, 26 dic 2026: «dicen que están en un estado avanzado y ni siquiera me ha llegado el lead»).
  // Esas líneas son un intento; «le escribió» queda solo con un mensaje que conste: la Bandeja, un
  // «Le escribí» anotado o un envío confirmado.
  var TXT_INTENTO = /^(Abrió WhatsApp desde la ficha|Envió mensaje de WhatsApp \(día|Lo llamó desde Contactos|Le escribió al correo desde Contactos)/;
  // Desde el 22 dic 2026 a la 1:37 p. m. (regla de Salomón: los leads de antes se quedan como estaban).
  var DESDE_INTENTO = Date.parse("2026-12-22T18:37:00Z");
  function esIntento(a) {
    var d = (a && a.datos) || {};
    if (d.confirmado || d.anotado) return false;
    if (t(a && a.created_at) != null && t(a.created_at) < DESDE_INTENTO) return false;
    return !!d.intento || TXT_INTENTO.test(String((a && a.texto) || ""));
  }
  function haceCorto(desde, ahora) {
    var x = t(desde); if (x == null) return "";
    var m = Math.max(0, Math.round((ahora - x) / 60000));
    if (m < 60) return "hace " + (m <= 1 ? "1 minuto" : m + " min");
    var h = Math.floor(m / 60); if (h < 24) return "hace " + plural(h, "hora", "horas");
    return hace(Math.floor(h / 24));
  }
  function hora(iso) {
    var x = t(iso); if (x == null) return "";
    var d = new Date(x + BOGOTA_MS), h = d.getUTCHours(), mi = d.getUTCMinutes();
    return ((h % 12) || 12) + ":" + (mi < 10 ? "0" : "") + mi + (h < 12 ? " a. m." : " p. m.");
  }
  function pasos(c, d, ctx) {
    ctx = ctx || {}; d = d || {};
    var ahora = ctx.ahora || Date.now(), usuarios = ctx.usuarios || {};
    var acts = ordenar(d.acts || [], "created_at"), msgs = ordenar(d.msgs || [], "created_at");
    function aviso(k) { return acts.filter(function (a) { return a.datos && a.datos.aviso === k; })[0] || null; }
    var primero = aviso("primer_mensaje"), segundo = aviso("segundo_mensaje"), sinWa = aviso("sin_whatsapp"),
        pase = aviso("lomi") || aviso("sin_autorizar"), sinResp = aviso("sin_respuesta"),
        correoLeido = acts.filter(function (a) { return a.datos && a.datos.correo_leido; })[0] || null;
    var lomiMsgs = msgs.filter(function (m) { return m.direccion === "salida" && !/^equipo:/.test(m.herramienta_usada || ""); });
    var entrada = msgs.filter(function (m) { return m.direccion === "entrada"; })[0] || null;
    var pasoMsg = msgs.filter(function (m) { return /(^|,)pasar_a_humano(,|$)/.test(m.herramienta_usada || ""); })[0] || null;
    var equipo = msgs.filter(function (m) { return m.direccion === "salida" && /^equipo:/.test(m.herramienta_usada || ""); })
      .concat(acts.filter(function (a) { return a.usuario_id && /^(whatsapp|llamada|correo)$/.test(a.tipo || "") && !esIntento(a); }));
    equipo = ordenar(equipo, "created_at")[0] || null;
    var intento = equipo ? null : (ordenar(acts.filter(function (a) { return a.usuario_id && esIntento(a); }), "created_at")[0] || null);
    var cita = ordenar(d.citas || [], "fecha_hora")[0] || null;
    var orden = ORDEN[c.etapa];
    var asesorId = (pase && pase.datos.asesor_id) || (sinWa && sinWa.datos.asesor_id) || c.asesor_id;
    var asesor = NOMBRE_CORTO[asesorId] || (String(usuarios[asesorId] || "").trim().split(/\s+/)[0]) || "el asesor";
    var entradas = msgs.filter(function (m) { return m.direccion === "entrada"; });

    var p = PASOS.map(function (x) { return { k: x.k, n: x.n, hecho: false, at: null, detalle: "" }; });
    function marca(i, at, detalle, extra) { p[i].hecho = true; p[i].at = at || null; p[i].detalle = detalle || ""; if (extra) Object.keys(extra).forEach(function (k) { p[i][k] = extra[k]; }); }

    marca(0, c.created_at, ctx.fuente ? "Por " + ctx.fuente(c) : "");
    var escribioPrimero = entrada && (!lomiMsgs.length || t(entrada.created_at) <= t(lomiMsgs[0].created_at));
    if (escribioPrimero) marca(1, entrada.created_at, "El cliente le escribió primero a Lomi", { n: "Escribió a Lomi" });
    else if (primero || lomiMsgs.length) marca(1, (primero || lomiMsgs[0]).created_at, segundo ? "Le volvió a escribir a las " + hora(segundo.created_at) : "");
    else if (sinWa) marca(1, sinWa.created_at, "No se le pudo escribir: " + ((sinWa.datos && sinWa.datos.motivo) || "sin WhatsApp"), { n: "Sin WhatsApp", salto: true });
    if (entrada) marca(2, entrada.created_at, "");
    else if (sinWa) { p[2].salto = true; p[2].detalle = "No aplica: sin WhatsApp"; }
    var aviso2 = pase || (sinWa && sinWa.datos && sinWa.datos.avisado ? sinWa : null);
    if (aviso2 || pasoMsg) {
      var env = (aviso2 && aviso2.datos && aviso2.datos.envios) || [];
      var alAsesor = env.filter(function (x) { return x.para === "asesor"; })[0] || env.filter(function (x) { return x.para === "angelica"; })[0];
      var ent = alAsesor && ENTREGA[alAsesor.estado] ? ENTREGA[alAsesor.estado] : "";
      var sinAut = aviso2 && aviso2.datos && aviso2.datos.aviso === "sin_autorizar";
      marca(3, (aviso2 || pasoMsg).created_at, "A " + asesor + (ent ? " (" + ent + ")" : "") + (sinAut ? " · sin autorizar datos" : ""), { n: "Pasó a " + asesor, entrega: ent, sinAutorizar: sinAut });
    }
    // Leads que el equipo atendió sin pasar por Lomi (los de antes del 21 dic, o escritos a mano):
    // los pasos de Lomi no aplican.
    // Solo cuenta si consta un mensaje del equipo: la etapa sola (p. ej. «contactado» porque el correo
    // del portal salió leído) no dice que alguien le escribió.
    var sinLomi = !p[1].hecho && !entrada && !!equipo;
    if (sinLomi) [1, 2, 3].forEach(function (j) { p[j].salto = true; p[j].detalle = "No pasó por Lomi: lo atendió el equipo directamente"; });
    if (equipo) marca(4, equipo.created_at, "", { n: asesor.charAt(0).toUpperCase() + asesor.slice(1) + " le escribió" });
    else if (intento) { p[4].detalle = "Abrió WhatsApp el " + fechaTxt(intento.created_at) + " " + hora(intento.created_at) + "; falta anotar si le escribió"; p[4].intento = intento.created_at; }
    else if (orden != null && orden >= ORDEN.cita && c.etapa !== "perdido") marca(4, null, "");
    if (cita) marca(5, cita.fecha_hora, fechaTxt(cita.fecha_hora) + " " + hora(cita.fecha_hora));
    else if (orden != null && orden >= ORDEN.cita && c.etapa !== "perdido") marca(5, null, "");
    if (c.etapa === "cerrado") marca(6, c.cerrado_at, "Negocio cerrado");
    else if (c.etapa === "perdido") { p[6].hecho = true; p[6].n = "Descartado"; p[6].perdido = true; p[6].detalle = texto(c.motivo_perdida || ""); }

    // Si un paso de más adelante ya está hecho (p. ej. tiene cita en el calendario), los de antes que faltan
    // se hicieron por fuera: el asesor lo atendió directo (llamada o su propio WhatsApp).
    var ultimoHecho = -1; p.forEach(function (x, j) { if (x.hecho && j < 6) ultimoHecho = j; });
    for (var g = 1; g < ultimoHecho; g++) if (!p[g].hecho && !p[g].salto) { p[g].salto = true; p[g].detalle = p[g].detalle || "Se hizo por fuera de Lomi: el asesor lo atendió directo"; }
    // Paso en que va: el primero sin hacer (los saltos cuentan como hechos).
    var i = 0; while (i < p.length && (p[i].hecho || p[i].salto)) i++;
    var grupo, razon;
    if (c.etapa === "cerrado") { grupo = "cerrado"; razon = "Negocio cerrado."; i = 7; }
    else if (c.etapa === "perdido") { grupo = "descartado"; var mp = texto(c.motivo_perdida || "").replace(/^Descartado:?\s*/i, ""); razon = "Descartado" + (mp ? ": " + mp : "") + (/[.!?]$/.test(mp) ? "" : "."); i = 7; }
    else if (i === 1) { grupo = "sin_lomi"; razon = correoLeido
        ? "Nadie le ha escrito: el correo del portal salió leído y se dio por contestado, pero no consta ningún mensaje. Llegó " + haceCorto(c.created_at, ahora) + "."
        : "Lomi todavía no le escribe. Llegó " + haceCorto(c.created_at, ahora) + "."; }
    else if (i === 2) {
      if (sinResp) { grupo = "sin_respuesta"; razon = "No contestó los 2 mensajes de Lomi (" + hora(primero && primero.created_at) + " y " + hora(segundo && segundo.created_at) + ")."; }
      else { grupo = "esperando"; razon = segundo ? "Lomi le escribió 2 veces; el cliente aún no contesta (último " + haceCorto(segundo.created_at, ahora) + ")."
                                           : "Lomi le escribió " + haceCorto(p[1].at, ahora) + " y el cliente aún no contesta."; }
    }
    else if (i === 3) {
      var ultEntrada = entradas[entradas.length - 1];
      var viejo = ultEntrada && ahora - t(ultEntrada.created_at) > 2 * 3600000;
      grupo = "con_lomi"; razon = viejo ? "El cliente habló con Lomi (último mensaje " + haceCorto(ultEntrada.created_at, ahora) + "), pero Lomi aún no se lo pasa al asesor."
                                        : "El cliente le contestó a Lomi " + haceCorto(entrada && entrada.created_at, ahora) + "; Lomi lo está filtrando."; }
    else if (i === 4) { grupo = "con_asesor"; razon = "Lomi se lo pasó a " + asesor + " " + haceCorto(p[3].at, ahora) + (p[3].entrega ? " (" + p[3].entrega + ")" : "") +
        (p[3].sinAutorizar ? ", aunque el cliente no ha autorizado sus datos" : "") +
        (p[4].intento ? "; abrió WhatsApp " + haceCorto(p[4].intento, ahora) + ", pero no consta que le escribió." : "; " + asesor + " aún no le escribe."); }
    else if (i === 5) { grupo = "sin_cita"; razon = (equipo ? asesor.charAt(0).toUpperCase() + asesor.slice(1) : "El equipo") + " ya le escribió" + (p[4].at ? " " + haceCorto(p[4].at, ahora) : "") + "; aún no tiene cita (ni en el calendario ni en Contactos)."; }
    else { grupo = "con_cita"; razon = "Tiene cita" + (cita ? " el " + p[5].detalle : "") + "; falta cerrar."; }
    // Última vez que alguien del equipo anotó o hizo algo con este lead (para «le falta anotar»).
    var ultEq = msgs.filter(function (m) { return m.direccion === "salida" && /^equipo:/.test(m.herramienta_usada || ""); })
      .concat(acts.filter(function (a) { return a.usuario_id; }))
      .concat((d.segs || []).filter(function (s) { return s.hecho && s.hecho_por; }).map(function (s) { return { created_at: s.hecho_at }; }))
      .map(function (x) { return t(x.created_at); }).filter(Boolean).sort(function (a, b) { return b - a; })[0] || null;
    return { pasos: p, actual: i, grupo: grupo, grupoNombre: EN_QUE_VA[grupo], razon: razon, asesor: asesor,
      ultimoEquipo: ultEq ? new Date(ultEq).toISOString() : null, cita: cita ? cita.fecha_hora : null };
  }
  // HTML de la línea (las páginas ponen el CSS de .lp). esc: la función de cada página para escapar texto.
  function htmlPasos(r, esc) {
    esc = esc || function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); };
    return '<div class="lp lp-' + r.grupo + '"><ol>' + r.pasos.map(function (x, j) {
      var cl = x.perdido ? "no-ok" : x.salto ? "salto" : x.hecho ? "si" : j === r.actual ? "ya" : "";
      var tip = x.n + (x.at ? " · " + fechaTxt(x.at) + " " + hora(x.at) : "") + (x.detalle ? " · " + x.detalle : "");
      return '<li class="' + cl + '" title="' + esc(tip) + '"><i></i><span>' + esc(x.n) + '</span></li>';
    }).join("") + '</ol><p class="lp-txt"><b>' + esc(r.grupoNombre) + ':</b> ' + esc(r.razon) + '</p></div>';
  }
  var CSS_PASOS = ".lp{margin:.55rem 0 .2rem}.lp ol{list-style:none;display:flex;margin:0;padding:0;gap:0}" +
    ".lp li{flex:1;min-width:0;position:relative;text-align:center;font-size:.68rem;line-height:1.15;color:#8a93a6}" +
    ".lp li i{display:block;width:.8rem;height:.8rem;border-radius:50%;margin:0 auto .3rem;background:#2b3448;border:2px solid #3a4560;position:relative;z-index:1}" +
    ".lp li:not(:first-child)::before{content:'';position:absolute;top:.38rem;right:50%;width:100%;height:2px;background:#3a4560}" +
    ".lp li.si i{background:#2ecc71;border-color:#2ecc71}.lp li.si:not(:first-child)::before,.lp li.ya:not(:first-child)::before{background:#2ecc71}" +
    ".lp li.si span{color:#cfe9d9}.lp li.ya i{background:#f5b041;border-color:#f5b041;box-shadow:0 0 0 4px rgba(245,176,65,.25)}.lp li.ya span{color:#f5c77a;font-weight:700}" +
    ".lp li.salto i{background:transparent;border-style:dashed;border-color:#8a93a6}.lp li.no-ok i{background:#e57373;border-color:#e57373}" +
    ".lp li span{display:block;overflow:hidden;text-overflow:ellipsis;padding:0 2px}" +
    ".lp-txt{margin:.45rem 0 0;font-size:.85rem;color:#c9d1e0}.lp-txt b{color:#fff}" +
    ".lp-sin_respuesta .lp-txt b,.lp-descartado .lp-txt b{color:#e57373}.lp-con_asesor .lp-txt b{color:#f5c77a}" +
    "@media(max-width:560px){.lp li span{font-size:.6rem}}";


  // ---------- Informe de la gestión de todos los leads (Salomón, 22 dic 2026) ----------
  // «Cómo quedan, si han habido respuestas o no, y el porqué», de un vistazo, al entrar al panel.
  // Se arma con la línea de 7 pasos de cada lead (pasos()), así cuadra con lo que ve cada tarjeta.
  var INICIO_LOMI = "2026-12-21T18:00:00Z"; // desde aquí Lomi escribe sola el primer mensaje
  // El informe cuenta desde el 22 dic 2026 (Salomón: «Empecemos con lo que podemos controlar desde el
  // inicio, o sea, desde hoy»). Lo de antes queda por fuera, sin corregirlo.
  var INICIO_INFORME = "2026-12-22T05:00:00Z"; // 22 dic, 12:00 a. m. en Bogotá
  var HORA_MS = 3600000;
  function mediana(arr) {
    var a = arr.filter(function (x) { return x != null && x >= 0; }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
  }
  function duracion(ms) {
    if (ms == null) return "sin datos";
    var m = Math.round(ms / 60000);
    if (m < 60) return (m <= 1 ? "1 minuto" : m + " minutos");
    var h = Math.round(m / 60); if (h < 48) return plural(h, "hora", "horas");
    return plural(Math.round(h / 24), "día", "días");
  }
  function informe(leads, ps, ctx) {
    ctx = ctx || {};
    var ahora = ctx.ahora || Date.now();
    var fuente = ctx.fuente || function (c) { return c.canal || c.fuente || "Sin dato"; };
    var r = { total: 0, lomi: 0, sinWa: 0, contestaron: 0, pasaron: 0, asesor: 0, cita: 0, cerrados: 0, descartados: 0,
      grupos: {}, asesores: {}, fuentes: {}, atencion: [], tiempos: {} };
    var tLomi = [], tResp = [], tAsesor = [];
    (leads || []).forEach(function (c) {
      var x = ps[c.id]; if (!x) return;
      if (ctx.excluir && ctx.excluir(c)) return; // pruebas del propio equipo
      var P = x.pasos; r.total++;
      var lomiEscribio = P[1].hecho && !P[1].salto && P[1].n !== "Escribió a Lomi";
      if (P[1].hecho && !P[1].salto) r.lomi++;
      if (P[1].salto && P[1].n === "Sin WhatsApp") r.sinWa++;
      if (P[2].hecho) r.contestaron++;
      if (P[3].hecho) r.pasaron++;
      if (P[4].hecho) r.asesor++;
      if (P[5].hecho) r.cita++;
      if (x.grupo === "cerrado") r.cerrados++;
      if (x.grupo === "descartado") r.descartados++;
      r.grupos[x.grupo] = (r.grupos[x.grupo] || 0) + 1;
      var a = x.asesor && x.asesor !== "el asesor" ? x.asesor.charAt(0).toUpperCase() + x.asesor.slice(1) : "Sin asesor";
      var fa = r.asesores[a] || (r.asesores[a] = { nombre: a, leads: 0, sinEscribir: 0, sinCita: 0, conCita: 0, faltaAnotar: 0 });
      fa.leads++;
      if (x.grupo === "con_asesor") fa.sinEscribir++;
      if (x.grupo === "sin_cita") fa.sinCita++;
      if (x.grupo === "con_cita" || x.grupo === "cerrado") fa.conCita++;
      var f = fuente(c), ff = r.fuentes[f] || (r.fuentes[f] = { nombre: f, leads: 0, contestaron: 0 });
      ff.leads++; if (P[2].hecho) ff.contestaron++;
      if (lomiEscribio && P[1].at && t(c.created_at) >= t(INICIO_LOMI)) tLomi.push(t(P[1].at) - t(P[0].at));
      if (lomiEscribio && P[2].hecho && P[2].at) tResp.push(t(P[2].at) - t(P[1].at));
      if (P[3].at && P[4].at) tAsesor.push(t(P[4].at) - t(P[3].at));
      // Lo que necesita a alguien ahora, del más urgente al menos.
      var u = null;
      if (x.grupo === "con_asesor" && P[3].at && ahora - t(P[3].at) > 2 * HORA_MS) u = 1;
      else if (x.grupo === "con_lomi" && /aún no se lo pasa/.test(x.razon)) u = 2;
      else if (x.grupo === "sin_lomi" && t(c.created_at) >= t(INICIO_LOMI) && ahora - t(c.created_at) > 30 * 60000) u = 3;
      // Le falta anotar en la plataforma (Salomón, 22 dic 2026): Angélica le pregunta al asesor; aquí no se le escribe a nadie.
      var falta = faltaAnotar(x, ahora);
      if (falta) { fa.faltaAnotar++; if (!u) { u = 4; x = Object.assign({}, x, { razon: falta }); } }
      if (u) r.atencion.push({ id: c.id, nombre: texto(c.nombre) || "Sin nombre", grupo: x.grupo, razon: x.razon, orden: u, desde: t((x.grupo === "con_asesor" ? P[3].at : null) || c.created_at) || 0 });
    });
    r.atencion.sort(function (a, b) { return a.orden - b.orden || a.desde - b.desde; });
    r.tiempos = { lomi: mediana(tLomi), respuesta: mediana(tResp), asesor: mediana(tAsesor) };
    return r;
  }
  // Si el lead ya es del asesor y no hay nada anotado: 24 horas sin novedad, o la cita ya pasó y nadie dijo cómo le fue.
  function faltaAnotar(x, ahora) {
    if (!x || ["sin_cita", "con_cita"].indexOf(x.grupo) < 0) return "";
    var ult = t(x.ultimoEquipo) || 0, ase = x.asesor && x.asesor !== "el asesor" ? x.asesor.charAt(0).toUpperCase() + x.asesor.slice(1) : "El asesor";
    if (x.grupo === "con_cita") {
      var tc = t(x.cita);
      if (tc && ahora - tc > 3 * HORA_MS && ult < tc) return "La cita ya pasó y " + ase + " no ha anotado cómo le fue";
      return "";
    }
    if (ahora - ult > 24 * HORA_MS) return ase + " no anota nada de este lead hace más de 24 horas";
    return "";
  }
  // Botones de un clic para que el asesor anote lo que hizo (Salomón, 22 dic 2026). Cada uno guarda una línea
  // en el historial del lead con quién y cuándo; el informe y la línea de 7 pasos la leen de ahí.
  var ANOTAR = [
    { k: "llame", n: "Lo llamé", i: "telefono", tipo: "llamada", texto: "Lo llamé" },
    { k: "escribi", n: "Le escribí", i: "chat", tipo: "whatsapp", texto: "Le escribí por WhatsApp" },
    { k: "no_contesta", n: "No contestó", i: "ojo-no", tipo: "nota", texto: "No contestó" },
    { k: "agende", n: "Agendé cita", i: "calendario", tipo: "nota", texto: "Agendé una cita", etapa: "cita" },
    { k: "visita", n: "Hicimos la visita", i: "casa", tipo: "cita", texto: "Hicimos la visita" },
    { k: "opciones", n: "Le mandé otras opciones", i: "casa", tipo: "whatsapp", texto: "Le mandé otras opciones de inmuebles" },
    { k: "no_interesa", n: "No le interesa", i: "papelera", tipo: "nota", texto: "Dijo que no le interesa" }
  ];
  function htmlAnotar(fn, id) {
    return '<div class="an"><div class="an-t">¿Qué hiciste con este lead? <span>Un clic y queda anotado</span></div><div class="an-b">' +
      ANOTAR.map(function (a) { return '<button type="button" class="an-btn" onclick="' + fn + "('" + id + "','" + a.k + "',this)\"><i class=lzi data-i=" + a.i + '></i> ' + a.n + '</button>'; }).join("") + '</div></div>';
  }
  var CSS_ANOTAR = ".an{margin:.6rem 0;padding:.7rem .8rem;border:1px solid rgba(201,169,110,.35);border-radius:12px;background:rgba(201,169,110,.06)}" +
    ".an-t{font-weight:700;font-size:.9rem;margin-bottom:.5rem}.an-t span{font-weight:400;opacity:.7;font-size:.8rem;margin-left:.3rem}" +
    ".an-b{display:flex;flex-wrap:wrap;gap:.4rem}.an-btn{display:inline-flex;align-items:center;gap:.3rem;min-height:40px;padding:.4rem .75rem;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:inherit;font:inherit;font-size:.85rem;cursor:pointer}" +
    ".an-btn:hover{border-color:#c9a96e}.an-btn.ok{border-color:#3fb67f;color:#3fb67f}.an-btn[disabled]{opacity:.6;cursor:wait}";
  function pct(n, d) { return d ? Math.round(n * 100 / d) + " %" : "—"; }
  function htmlInforme(r, esc, op) {
    op = op || {};
    esc = esc || function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); };
    var enlace = op.enlace || function (id) { return "seguimiento.html?id=" + encodeURIComponent(id); };
    if (!r.total) return '<div class="inf"><p class="inf-sub">No llegaron leads en este periodo.</p></div>';
    var h = '<div class="inf">';
    h += '<p class="inf-top"><b>' + plural(r.total, "lead", "leads") + '</b> · ' + r.contestaron + ' contestaron (' + pct(r.contestaron, r.lomi) + ' de a los que Lomi les escribió) · ' +
      (r.atencion.length ? '<b class="inf-alerta">' + plural(r.atencion.length, "necesita", "necesitan") + ' atención</b>' : '<b class="inf-ok">nada atrasado</b>') + '</p>';
    var emb = [["Llegaron", r.total], ["Lomi les escribió", r.lomi], ["Contestaron", r.contestaron], ["Pasaron al asesor", r.pasaron], ["El asesor les escribió", r.asesor], ["Tienen cita", r.cita], ["Cerrados", r.cerrados]];
    h += '<div class="inf-emb">' + emb.map(function (e, i) {
      return '<div class="inf-paso"><span class="inf-n">' + e[1] + '</span><span class="inf-l">' + esc(e[0]) + '</span>' +
        '<span class="inf-bar"><i style="width:' + (r.total ? Math.round(e[1] * 100 / r.total) : 0) + '%"></i></span>' +
        (i ? '<span class="inf-p">' + pct(e[1], r.total) + '</span>' : '<span class="inf-p">&nbsp;</span>') + '</div>';
    }).join("") + '</div>';
    var max = op.compacto ? 5 : 12;
    h += '<h4>Necesitan atención ahora</h4>';
    h += r.atencion.length ? '<ul class="inf-at">' + r.atencion.slice(0, max).map(function (a) {
      return '<li><a href="' + esc(enlace(a.id)) + '"' + (op.abrir ? ' onclick="' + op.abrir + "('" + esc(a.id) + "');return false\"" : "") + '><b>' + esc(a.nombre) + '</b> · ' + esc(a.razon) + '</a></li>';
    }).join("") + (r.atencion.length > max ? '<li class="inf-mas">y ' + (r.atencion.length - max) + ' más en Seguimiento</li>' : '') + '</ul>'
      : '<p class="inf-sub">Ninguno: no hay leads esperando al asesor ni a Lomi.</p>';
    if (op.compacto) return h + '</div>';
    h += '<h4>Por qué no avanzan</h4><ul class="inf-por">' +
      [["esperando", "Lomi les escribió y aún no contestan"], ["sin_respuesta", "No contestaron los 2 mensajes de Lomi"], ["con_lomi", "Contestaron y siguen hablando con Lomi"],
       ["con_asesor", "Lomi ya se los pasó y el asesor aún no les escribe"], ["sin_cita", "El asesor ya les escribió y aún no tienen cita"], ["sin_lomi", "Lomi todavía no les escribe"]]
        .filter(function (g) { return r.grupos[g[0]]; }).map(function (g) { return '<li><b>' + r.grupos[g[0]] + '</b> ' + esc(g[1]) + '</li>'; }).join("") +
      (r.sinWa ? '<li><b>' + r.sinWa + '</b> no tenían WhatsApp: Lomi no les pudo escribir y pasaron directo al asesor</li>' : '') +
      (r.descartados ? '<li><b>' + r.descartados + '</b> descartados</li>' : '') + '</ul>';
    h += '<h4>Tiempos (lo normal)</h4><ul class="inf-por">' +
      '<li>Lomi les escribe en <b>' + esc(duracion(r.tiempos.lomi)) + '</b> desde que llegan</li>' +
      '<li>Los clientes le contestan a Lomi en <b>' + esc(duracion(r.tiempos.respuesta)) + '</b></li>' +
      '<li>El asesor les escribe en <b>' + esc(duracion(r.tiempos.asesor)) + '</b> desde que Lomi se los pasa</li></ul>';
    var as = Object.keys(r.asesores).map(function (k) { return r.asesores[k]; }).sort(function (a, b) { return b.leads - a.leads; });
    h += '<h4>Por asesor</h4><table class="inf-t"><tr><th>Asesor</th><th>Leads</th><th>Sin escribirles</th><th>Sin cita</th><th>Con cita</th><th>Le falta anotar</th></tr>' +
      as.map(function (a) { return '<tr><td>' + esc(a.nombre) + '</td><td>' + a.leads + '</td><td' + (a.sinEscribir ? ' class="inf-alerta"' : '') + '>' + a.sinEscribir + '</td><td>' + a.sinCita + '</td><td>' + a.conCita + '</td><td' + (a.faltaAnotar ? ' class="inf-alerta"' : '') + '>' + a.faltaAnotar + '</td></tr>'; }).join("") + '</table>';
    var fs = Object.keys(r.fuentes).map(function (k) { return r.fuentes[k]; }).sort(function (a, b) { return b.leads - a.leads; });
    h += '<h4>Por dónde llegaron</h4><table class="inf-t"><tr><th>Fuente</th><th>Leads</th><th>Contestaron</th></tr>' +
      fs.map(function (f) { return '<tr><td>' + esc(f.nombre) + '</td><td>' + f.leads + '</td><td>' + pct(f.contestaron, f.leads) + '</td></tr>'; }).join("") + '</table>';
    return h + '</div>';
  }
  var CSS_INFORME = ".inf{color:#c9d1e0}.inf h4{margin:1.1rem 0 .45rem;font-size:.95rem;color:#fff}.inf-top{margin:0 0 .8rem;font-size:1rem}.inf-top b{color:#fff}" +
    ".inf-alerta{color:#f5b041!important}.inf-ok{color:#2ecc71!important}.inf-sub{color:#8a93a6;margin:.2rem 0}" +
    ".inf-emb{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:.5rem}" +
    ".inf-paso{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:.6rem .65rem;display:flex;flex-direction:column;gap:.2rem}" +
    ".inf-n{font-size:1.5rem;font-weight:700;color:#fff;line-height:1}.inf-l{font-size:.78rem}.inf-p{font-size:.72rem;color:#8a93a6}" +
    ".inf-bar{height:5px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}.inf-bar i{display:block;height:100%;background:#c9a96e}" +
    ".inf-at,.inf-por{margin:0;padding-left:1.1rem}.inf-at li,.inf-por li{margin:.3rem 0;font-size:.88rem}.inf-at a{color:#c9d1e0;text-decoration:none}.inf-at a:hover{text-decoration:underline}.inf-at b,.inf-por b{color:#fff}.inf-mas{color:#8a93a6;list-style:none}" +
    ".inf-t{border-collapse:collapse;width:100%;font-size:.86rem}.inf-t th,.inf-t td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid rgba(255,255,255,.08)}.inf-t th{color:#8a93a6;font-weight:600}";
  // Carga lo necesario para la línea de pasos y el informe (navegador, con la sesión del usuario).
  async function cargarInforme(sb, desdeIso) {
    async function lotes(arr, n, f) { var out = []; for (var i = 0; i < arr.length; i += n) { var r = await f(arr.slice(i, i + n)); if (r.error) throw r.error; out = out.concat(r.data || []); } return out; }
    var rc = await sb.from("contactos").select("id,created_at,nombre,telefono,tipo,etapa,motivo_perdida,cerrado_at,asesor_id,fuente,canal,propiedad_id").gte("created_at", desdeIso).neq("tipo", "propietario").order("created_at", { ascending: false });
    if (rc.error) throw rc.error;
    var C = rc.data || [], ids = C.map(function (c) { return c.id; });
    var res = await Promise.all([
      lotes(ids, 60, function (l) { return sb.from("contacto_actividades").select("contacto_id,created_at,tipo,usuario_id,datos").in("contacto_id", l).order("created_at"); }),
      lotes(ids, 80, function (l) { return sb.from("msj_conversaciones").select("id,contacto_id").in("contacto_id", l); }),
      lotes(ids, 80, function (l) { return sb.from("contacto_seguimientos").select("contacto_id,hecho,hecho_at,hecho_por").in("contacto_id", l); }),
      lotes(ids, 80, function (l) { return sb.from("citas").select("contacto_id,fecha_hora").in("contacto_id", l); }),
      sb.from("perfiles_usuarios").select("id,nombre_completo,telefono").then(function (r) { return r.data || []; })
    ]);
    var msgs = await lotes(res[1].map(function (v) { return v.id; }), 20, function (l) { return sb.from("msj_mensajes").select("conversacion_id,direccion,herramienta_usada,created_at").in("conversacion_id", l).order("created_at"); });
    var usuarios = {}, equipo = {}; res[4].forEach(function (u) { usuarios[u.id] = u.nombre_completo || ""; var d = String(u.telefono || "").replace(/\D/g, "").slice(-10); if (d.length === 10) equipo[d] = true; });
    var idx = { acts: indexar(res[0], "contacto_id"), convs: indexar(res[1], "contacto_id"), segs: indexar(res[2], "contacto_id"), citas: indexar(res[3], "contacto_id"), msgs: indexar(msgs, "conversacion_id") };
    return { C: C, idx: idx, usuarios: usuarios, esDelEquipo: function (c) { return !!equipo[String(c.telefono || "").replace(/\D/g, "").slice(-10)]; } };
  }

  return { esIntento: esIntento,
    DIAS_DESCARTABLE: DIAS_DESCARTABLE, DIAS_EN_RIESGO: DIAS_EN_RIESGO, INICIO_CRM: INICIO_CRM,
    ETAPAS: ETAPAS, AVANZADAS: AVANZADAS, ESTADOS: ESTADOS, MOTIVOS: MOTIVOS,
    evaluar: evaluar, recorrido: recorrido, senales: senales, pendientes: pendientes, etapaAlcanzada: etapaAlcanzada,
    negocioDe: negocioDe, negocioProp: negocioProp, filtrar: filtrar, conteoEstados: conteoEstados, porInmueble: porInmueble,
    indexar: indexar, datosDe: datosDe, ymd: ymd, fechaTxt: fechaTxt, etapaNombre: etapaNombre, texto: texto,
    PASOS: PASOS, EN_QUE_VA: EN_QUE_VA, pasos: pasos, htmlPasos: htmlPasos, CSS_PASOS: CSS_PASOS, hora: hora,
    INICIO_LOMI: INICIO_LOMI, INICIO_INFORME: INICIO_INFORME, informe: informe, htmlInforme: htmlInforme, CSS_INFORME: CSS_INFORME, cargarInforme: cargarInforme, duracion: duracion,
    ANOTAR: ANOTAR, htmlAnotar: htmlAnotar, CSS_ANOTAR: CSS_ANOTAR, faltaAnotar: faltaAnotar
  };
});
