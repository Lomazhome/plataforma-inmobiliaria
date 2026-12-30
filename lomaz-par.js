/* LoMaz Home · Inmuebles en «Venta y arriendo».

   Finca Raíz y Metrocuadrado aceptan UN solo negocio y UN solo precio por aviso
   (Finca Raíz: offer = sell | rent | lease; Metrocuadrado: 1 Venta, 2 Arriendo), y la tabla
   propiedades solo admite un negocio por registro. Por eso «Venta y arriendo» se guarda como
   DOS registros normales, uno de venta y uno de arriendo, unidos por propiedades.grupo_negocio.
   Así la web, los filtros, Lomi, Proppit y los formularios los siguen leyendo como siempre.

   Este archivo tiene las reglas y el envío a portales, sin nada de pantalla, para poder probarlo
   en tests/venta-y-arriendo.test.mjs. La parte visual está en lomaz-par-form.js.

   Regla de oro de los reintentos: nunca se crea un aviso nuevo si puede existir uno anterior.
   Antes de cada envío queda anotado «enviando»; si se pierde la respuesta, el aviso queda
   «sin confirmar» y solo se vuelve a crear cuando la persona lo autoriza (opción forzar).

   La edición de los inmuebles de un solo negocio (agregar-propiedad.html) usa este mismo motor
   para Finca Raíz: ver tests/editar-un-negocio.test.mjs. */
(function (raiz, fabrica) {
  var m = fabrica();
  if (typeof module === "object" && module.exports) module.exports = m;
  else raiz.LomazPar = m;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  var PAR = "venta_y_arriendo"; // valor del formulario; nunca se guarda en la base
  var FUNCIONES = "https://lniouebpuuuqctrgxoiw.supabase.co/functions/v1/";
  var PORTALES = { fincaraiz: "Finca Raíz", metrocuadrado: "Metrocuadrado", proppit: "Proppit" };
  var NEGOCIOS = { venta: "Venta", arriendo: "Arriendo" };
  var CERRADOS = ["vendida", "arrendada", "cerrada", "cancelada"];
  var MINIMO = 100000; // Metrocuadrado rechaza precios menores

  // ---------- Precios ----------
  function leerPrecio(v) {
    var d = String(v == null ? "" : v).replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "");
    return d ? parseInt(d, 10) : 0;
  }
  function formatoPrecio(n) {
    n = Math.round(Number(n) || 0);
    return n > 0 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "";
  }
  function validarPrecios(venta, canon) {
    if (!(venta > 0)) return "Escribe el precio de venta.";
    if (!(canon > 0)) return "Escribe el canon de arriendo mensual.";
    if (venta < MINIMO || canon < MINIMO) return "El precio de venta y el canon deben ser de $100.000 o más.";
    if (canon >= venta) return "El canon de arriendo no puede ser igual o mayor que el precio de venta. Revisa si los valores quedaron cambiados.";
    return "";
  }

  // ---------- Títulos: «Se vende apartamento…» ⇄ «Se arrienda apartamento…» ----------
  function comoEl(modelo, texto) {
    if (modelo === modelo.toUpperCase()) return texto.toUpperCase();
    if (modelo.charAt(0) !== modelo.charAt(0).toLowerCase()) return texto.charAt(0).toUpperCase() + texto.slice(1);
    return texto;
  }
  function tituloPara(titulo, negocio) {
    var t = String(titulo || "").trim();
    if (!t) return "";
    var aArriendo = negocio === "arriendo", toco = false;
    function cambiar(re, texto) { t = t.replace(re, function (x) { toco = true; return comoEl(x, texto); }); }
    cambiar(/\b(venta\s*(y|o|\/)\s*arriendo|arriendo\s*(y|o|\/)\s*venta)\b/gi, negocio);
    cambiar(aArriendo ? /\bse\s+venden?\b/gi : /\bse\s+(arriendan?|alquilan?)\b/gi, aArriendo ? "se arrienda" : "se vende");
    cambiar(aArriendo ? /\b(vendo|venta)\b/gi : /\b(arriendo|alquiler)\b/gi, negocio);
    var yaLoDice = aArriendo ? /\b(arriendo|arrienda)\b/i : /\b(venta|vende)\b/i;
    if (!toco && !yaLoDice.test(t)) t += t === t.toUpperCase() ? " EN " + negocio.toUpperCase() : " en " + negocio;
    return t;
  }

  // ---------- Datos de los dos registros ----------
  // comun: columnas de propiedades tal como las arma el formulario. par: lo que cambia entre los dos.
  function datosPar(comun, par) {
    var venta = Object.assign({}, comun, {
      tipo_operacion: "venta", tipo_negocio: "venta", precio: par.precioVenta,
      titulo: String(par.tituloVenta || comun.titulo || "").trim()
    });
    var arriendo = Object.assign({}, comun, {
      tipo_operacion: "arriendo", tipo_negocio: "arriendo", precio: par.canon,
      titulo: String(par.tituloArriendo || "").trim() || tituloPara(venta.titulo, "arriendo"),
      descripcion: String(par.descripcionArriendo || "").trim() || comun.descripcion,
      precio_admin: par.adminIncluida ? 0 : Number(par.adminArriendo) || 0, // en 0, Finca Raíz la muestra como incluida en el canon
      acepta_creditos: false // el crédito solo aplica a la compra
    });
    return { venta: venta, arriendo: arriendo };
  }

  // ---------- Estado del inmueble: qué pasa con cada registro ----------
  // Vendido: ya no se puede arrendar, el arriendo se cierra.
  // Arrendado: la venta queda pausada (se puede reactivar sola si se vende con arrendatario).
  // Lo demás (activa, pausada, reservada, borrador) aplica igual a los dos.
  function estadosPar(nuevo) {
    if (nuevo === "vendida") return { venta: "vendida", arriendo: "cerrada" };
    if (nuevo === "arrendada") return { venta: "pausada", arriendo: "arrendada" };
    return { venta: nuevo, arriendo: nuevo };
  }
  // Botón Publicar / Pausar de una tarjeta: no revive ni toca un negocio que ya se cerró.
  function estadosTarjeta(nuevo, negocio, estadoOtro) {
    var e = estadosPar(nuevo), otro = negocio === "venta" ? "arriendo" : "venta";
    if (CERRADOS.indexOf(estadoOtro) !== -1) delete e[otro];
    return e;
  }
  // Un solo estado para mostrar en el formulario.
  function estadoConjunto(v, a) {
    if (v === "vendida") return "vendida";
    if (a === "arrendada") return "arrendada";
    if (v === a) return v;
    return v === "activa" || a === "activa" ? "activa" : v;
  }

  // ---------- Leer en qué va cada aviso ----------
  var UUID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
  function uno(re, t) { return (String(t || "").match(re) || [])[1] || ""; }
  function activo(e) { return /^(activo|activa|publicado|publicada|publicado_xml_feed)$/.test(String(e || "")); }
  function pausado(e) { return /^(pausado|pausada|inactivo)$/.test(String(e || "")); }
  function retirado(e) { return /^(retirado|retirada|eliminado)$/.test(String(e || "")); }
  function idsDeFila(r) {
    var url = String(r.url_publicacion || "").trim();
    return {
      listing_id: uno(new RegExp("^" + UUID + "$", "i"), url) || uno(new RegExp("listing(?:_id)?[=\\s:]+" + UUID, "i"), r.mensaje),
      property_id: uno(/fr_property_id[=\s:]+(\d{4,})/i, r.mensaje),
      task_id: uno(new RegExp("task(?:[_ ]id)?[=\\s:(]+" + UUID, "i"), r.mensaje)
    };
  }
  // Finca Raíz no deja cambiar el negocio de un aviso ya creado (mismos grupos que offerFor en la función).
  function ofertaFR(tipo) { return { arriendo: "rent", arriendo_temporal: "lease", alquiler_vacacional: "lease" }[tipo] || "sell"; }
  // Marcas que quedan en el mensaje mientras el aviso tenga cambios sin recibir.
  function marcas(mensaje) { return (String(mensaje || "").match(/\[(?:fotos_pendientes|aviso_de=\w+)\] ?/g) || []).join(""); }
  // Las fotos llegan como lista, como texto JSON o separadas por comas.
  function listaFotos(v) {
    if (typeof v === "string") { try { v = JSON.parse(v); } catch (_e) { v = v.split(","); } }
    return (Array.isArray(v) ? v : []).map(function (x) { return String(x || "").trim(); }).filter(Boolean);
  }
  // Lo que un aviso de Finca Raíz necesita saber de una edición. Sin el registro anterior, se envían las fotos.
  function cambiosAlEditar(antes, despues) {
    if (!antes) return { fotosCambiaron: true, negocioAntes: "" };
    return { fotosCambiaron: JSON.stringify(listaFotos(antes.fotos)) !== JSON.stringify(listaFotos(despues.fotos)), negocioAntes: antes.tipo_operacion || "" };
  }
  function estadoAviso(prop, historial, portal) {
    var vistos = [], guardado = (Array.isArray(prop.publicado_portales) ? prop.publicado_portales : []).filter(function (x) { return x && String(x.portal || "").toLowerCase() === portal; });
    // El aviso automático de Finca Raíz («Fincaraiz: …») solo dice que una tarea terminó, y reescribe todo el
    // historial: sirve para conocer un código que faltaba, no para deshacer una pausa o un retiro.
    var yaResuelto = guardado.some(function (x) { return x.listing_id || retirado(x.estado); });
    (historial || []).forEach(function (r) {
      if (String(r.portal || "").toLowerCase() !== portal) return;
      if (yaResuelto && /^Fincaraiz: /.test(r.mensaje || "")) return;
      vistos.push(Object.assign({ estado: r.estado || "", mensaje: r.mensaje || "", fecha: r.fecha || "" }, idsDeFila(r)));
    });
    guardado.forEach(function (x) {
      vistos.push({ estado: x.estado || "", mensaje: x.mensaje || "", fecha: x.fecha || "", listing_id: x.listing_id || "", property_id: x.property_id || "", task_id: x.task_id || "" });
    });
    function cuando(x) { return Date.parse(x.fecha) || 0; }
    vistos.sort(function (a, b) { return cuando(b) - cuando(a); });
    var a = Object.assign({ estado: "", mensaje: "", fecha: "", listing_id: "", property_id: "", task_id: "" }, vistos[0]);
    // Si el registro más nuevo no trae los códigos, se toman del anterior, sin pasar de un retiro.
    for (var i = 1; i < vistos.length && !retirado(vistos[i - 1].estado); i++) {
      if (retirado(vistos[i].estado)) break;
      ["listing_id", "property_id", "task_id"].forEach(function (k) { if (!a[k]) a[k] = vistos[i][k]; });
    }
    a.tareas = []; // todos los envíos desde el último retiro: el más nuevo pudo fallar y uno anterior sí haber creado el aviso
    for (var j = 0; j < vistos.length && !retirado(vistos[j].estado); j++) if (vistos[j].task_id && a.tareas.indexOf(vistos[j].task_id) === -1) a.tareas.push(vistos[j].task_id);
    if (retirado(a.estado)) a.listing_id = a.property_id = a.task_id = "";
    a.portal = portal;
    return a;
  }

  // ---------- Llamada a las funciones de los portales ----------
  function crearLlamar(sb) {
    return async function (ruta, cuerpo) {
      var key = sb.supabaseKey;
      var h = { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key };
      if (ruta.indexOf("metrocuadrado") === 0) {
        var s = await sb.auth.getSession(), t = s && s.data && s.data.session ? s.data.session.access_token : "";
        if (t) h["x-user-token"] = btoa(t);
      }
      var r = await fetch(FUNCIONES + ruta, { method: "POST", headers: h, body: JSON.stringify(cuerpo) });
      return { status: r.status, json: await r.json().catch(function () { return null; }) };
    };
  }

  // ---------- Motor: crea, actualiza, pausa y reintenta aviso por aviso ----------
  // d: { sb, llamar(ruta, cuerpo) → {status, json}, usuario: {id, email} }
  function crearMotor(d) {
    var sb = d.sb, colas = {};

    async function leerProp(id) {
      var r = await sb.from("propiedades").select("*").eq("id", id).single();
      if (r.error || !r.data) throw new Error("No se pudo leer el inmueble " + id + ".");
      return r.data;
    }
    async function leerHistorial(id) {
      var r = await sb.from("publicaciones_portales").select("portal,estado,mensaje,url_publicacion,fecha").eq("propiedad_id", id);
      return r.data || [];
    }
    async function aviso(id, portal) {
      var prop = await leerProp(id);
      return { prop: prop, a: estadoAviso(prop, await leerHistorial(id), portal) };
    }

    // Los dos portales trabajan al mismo tiempo: las anotaciones de un mismo inmueble van en fila.
    function enFila(id, fn) {
      var p = (colas[id] || Promise.resolve()).then(fn);
      colas[id] = p.catch(function () {});
      return p;
    }
    function registrar(id, portal, estado, ids, mensaje) {
      ids = ids || {};
      var fecha = new Date().toISOString(), cod = [];
      if (ids.listing_id) cod.push("listing_id=" + ids.listing_id);
      if (ids.property_id) cod.push("fr_property_id=" + ids.property_id);
      if (ids.task_id) cod.push("task_id=" + ids.task_id);
      var texto = (cod.join(" ") + (cod.length ? " | " : "") + (mensaje || "")).substring(0, 480);
      return enFila(id, async function () {
        var ins = await sb.from("publicaciones_portales").insert({ propiedad_id: id, portal: portal, estado: estado, mensaje: texto, url_publicacion: ids.listing_id || "", fecha: fecha, asesor_id: d.usuario.id });
        var p = await sb.from("propiedades").select("publicado_portales").eq("id", id).single();
        if (!p.error && p.data) {
          var lista = (Array.isArray(p.data.publicado_portales) ? p.data.publicado_portales : []).filter(function (x) { return x && String(x.portal || "").toLowerCase() !== portal; });
          lista.push({ portal: portal, estado: estado, listing_id: ids.listing_id || "", property_id: ids.property_id || "", task_id: ids.task_id || "", url: "", mensaje: texto.substring(0, 240), fecha: fecha });
          await sb.from("propiedades").update({ publicado_portales: lista }).eq("id", id);
        }
        return !ins.error;
      });
    }
    async function cerrar(id, portal, estado, ids, mensaje) {
      var guardo = await registrar(id, portal, estado, ids, mensaje).catch(function () { return false; });
      if (!guardo) mensaje += " OJO: no se pudo guardar este resultado en LoMaz Home; no lo reintentes sin revisar el portal.";
      return { ok: activo(estado) || pausado(estado) || retirado(estado), estado: estado, mensaje: mensaje };
    }
    function sinConfirmar(portal) {
      return { ok: false, estado: "enviando", mensaje: "Se envió a " + PORTALES[portal] + ", pero no llegó la respuesta. El aviso puede existir: revísalo en el portal antes de volver a enviarlo." };
    }
    // Deja anotado el intento ANTES de enviarlo. Sin esa anotación no se envía.
    async function anotarEnvio(id, portal, nota) {
      var ok = await registrar(id, portal, "enviando", null, nota || "Enviando el aviso.").catch(function () { return false; });
      if (!ok) throw new Error("No se pudo anotar el envío en LoMaz Home, así que el aviso no se envió. Intenta de nuevo.");
    }

    // ----- Finca Raíz -----
    function textoFR(j, porDefecto) { return String((j && (j.msg || j.detail || j.error)) || porDefecto).substring(0, 300); }
    async function leerTareaFR(taskId) {
      var r;
      try { r = await d.llamar("publicar-en-fincaraiz", { accion: "consultar_task", task_id: taskId }); } catch (_e) { return { que: "sin_respuesta" }; }
      var t = (r.json && r.json.task) || {}, c = (Array.isArray(t.content) ? t.content[0] : t.content) || {};
      var e = c.error && (c.error.message || (c.error.status && c.error.status.description) || (typeof c.error === "string" ? c.error : ""));
      if (c.listing_id) return { que: "creado", listing_id: String(c.listing_id), property_id: c.fr_property_id ? String(c.fr_property_id) : "" };
      if (c.status === "ERROR" || t.status === "ERROR") return { que: "fallo", mensaje: e || "Finca Raíz reportó un error en el aviso." };
      if (t.status && !/^(COMPLETED|FORWARDED)$/.test(t.status)) return { que: "en_proceso" };
      return { que: "sin_respuesta" };
    }
    async function activarFR(id, ids) {
      var r = null;
      try { r = await d.llamar("publicar-en-fincaraiz", { accion: "activar", propiedad_id: id, listing_id: ids.listing_id }); } catch (_e) { /* el aviso ya existe: se puede reintentar */ }
      var j = r && r.json;
      if (j && j.ok) return cerrar(id, "fincaraiz", "activo", ids, "Aviso publicado en Finca Raíz.");
      if (j && j.status === "en_proceso") return cerrar(id, "fincaraiz", "publicado", ids, "Aviso creado. Finca Raíz está terminando de activarlo.");
      return cerrar(id, "fincaraiz", "error", ids, "El aviso ya está creado, pero Finca Raíz no lo dejó visible: " + textoFR(j, "no respondió a la activación") );
    }
    function cuerpoFR(prop) { return Object.assign({}, prop, { contacto_email: d.usuario.email || null }); }
    async function crearFR(prop) {
      var id = prop.id, r;
      await anotarEnvio(id, "fincaraiz");
      try { r = await d.llamar("publicar-en-fincaraiz", { propiedad: cuerpoFR(prop) }); } catch (_e) { return sinConfirmar("fincaraiz"); }
      var j = r.json;
      if (!j || !j.status || j.status === "error_servidor" || (j.status === "error_api" && /respondio 5\d\d/.test(j.msg || ""))) return sinConfirmar("fincaraiz");
      var ids = { listing_id: j.listing_id || "", task_id: j.task_id || "" };
      if (ids.listing_id) return activarFR(id, ids);
      if (j.ok || j.status === "en_proceso") return cerrar(id, "fincaraiz", "en_proceso", ids, "Finca Raíz recibió el aviso y lo está procesando. Puede tardar unos minutos.");
      return cerrar(id, "fincaraiz", "error", null, textoFR(j, "Finca Raíz rechazó el aviso."));
    }
    // conFotos solo cuando cambiaron: Finca Raíz responde con error si recibe fotos que ya tiene cargadas.
    async function actualizarFR(prop, a, conFotos) {
      var ids = { listing_id: a.listing_id, property_id: a.property_id, task_id: a.task_id };
      async function enviar(fotos) {
        var r = null;
        try { r = await d.llamar("publicar-en-fincaraiz", { accion: "actualizar", propiedad: cuerpoFR(prop), listing_id: a.listing_id, omitir_fotos: !fotos }); } catch (_e) { /* actualizar se puede repetir sin duplicar */ }
        return r && r.json;
      }
      function recibido(x) { return !!x && (x.ok || x.status === "en_proceso"); }
      var j = await enviar(conFotos);
      if (recibido(j)) return { ok: true, ids: ids, nota: j.nota ? " " + j.nota : "" };
      // Que un problema con las fotos no deje el aviso con el precio viejo.
      if (conFotos && j && recibido(await enviar(false))) return { ok: false, res: await cerrar(prop.id, "fincaraiz", "error", ids, "[fotos_pendientes] El aviso recibió el precio y los datos, pero Finca Raíz no aceptó las fotos: " + textoFR(j, "sin detalle") + ". Revísalas allá o guarda otra vez.") };
      return { ok: false, res: await cerrar(prop.id, "fincaraiz", "error", ids, (conFotos ? "[fotos_pendientes] " : "") + "El aviso sigue publicado, pero no recibió los cambios: " + textoFR(j, "Finca Raíz no respondió")) };
    }
    async function ponerAlDiaFR(prop, a) {
      var u = await actualizarFR(prop, a, /fotos_pendientes/.test(a.mensaje));
      return u.ok ? activarFR(prop.id, u.ids) : u.res;
    }
    function pendientesFR(prop, a, o) {
      var fotos = !!o.fotosCambiaron || /\[fotos_pendientes\]/.test(a.mensaje), de = uno(/\[aviso_de=(\w+)\]/, a.mensaje) || o.negocioAntes || prop.tipo_operacion;
      var otro = ofertaFR(de) !== ofertaFR(prop.tipo_operacion);
      return { fotos: fotos, otro: otro, de: de, marcas: (fotos ? "[fotos_pendientes] " : "") + (otro ? "[aviso_de=" + de + "] " : "") };
    }
    // Lleva los cambios a un aviso que ya existe. Nunca crea otro.
    async function enviarCambiosFR(prop, a, o) {
      var p = pendientesFR(prop, a, o);
      if (p.otro) return cerrar(prop.id, "fincaraiz", "error", a, p.marcas + "No recibió los cambios: el aviso se creó como «" + p.de.replace(/_/g, " ") + "» y Finca Raíz no permite cambiarle el negocio. Retíralo y guarda otra vez con Finca Raíz marcado; se usará un aviso nuevo de tu plan.");
      var u = await actualizarFR(prop, a, p.fotos);
      if (!u.ok) return u.res;
      return activo(a.estado) ? cerrar(prop.id, "fincaraiz", "activo", u.ids, "Aviso actualizado en Finca Raíz." + (u.nota || "")) : activarFR(prop.id, u.ids);
    }
    async function buscarFR(a) {
      var ultima = null;
      for (var i = 0; i < a.tareas.length; i++) {
        var t = await leerTareaFR(a.tareas[i]);
        if (t.que === "creado") return Object.assign(t, { task_id: a.tareas[i] });
        if (!ultima || ultima.que === "fallo") ultima = t; // si alguno quedó en duda, manda la duda: solo es «fallo» cuando fallaron todos
      }
      return ultima;
    }
    // Si el aviso quedó en proceso, averigua si ya se creó. Devuelve null cuando hay que crearlo.
    // «porRevisar» avisa que la duda viene de antes: solo ahí tiene sentido ofrecer la opción forzar.
    async function resolverFR(prop, a, o) {
      var forzar = o.forzar;
      if (a.task_id) {
        var t = await buscarFR(a);
        if (t.que === "creado") {
          var ids = { listing_id: t.listing_id, property_id: t.property_id, task_id: t.task_id };
          return o.conCambios ? enviarCambiosFR(prop, Object.assign({}, a, ids, { estado: "en_proceso" }), o) : activarFR(prop.id, ids);
        }
        if (t.que === "en_proceso" && o.conCambios) {
          return Object.assign(await cerrar(prop.id, "fincaraiz", "en_proceso", { task_id: a.task_id }, pendientesFR(prop, a, o).marcas + "Finca Raíz todavía está creando el aviso, así que estos cambios no se enviaron. Guarda otra vez en unos minutos."), { sinEnviar: true });
        }
        if (t.que === "en_proceso") return { ok: false, estado: "en_proceso", mensaje: "Finca Raíz sigue procesando el aviso. Vuelve a revisar en unos minutos." };
        if (t.que === "fallo") return null;
        return forzar ? null : Object.assign(sinConfirmar("fincaraiz"), { porRevisar: true });
      }
      if (forzar) return null;
      if (a.estado === "enviando") return Object.assign(sinConfirmar("fincaraiz"), { porRevisar: true });
      if (activo(a.estado) || pausado(a.estado) || a.estado === "en_proceso") return { ok: false, estado: "enviando", porRevisar: true, mensaje: "LoMaz Home no tiene guardado el código de este aviso, así que no se envió nada para no duplicarlo. Revisa en Finca Raíz si existe." };
      return null;
    }
    async function publicarFR(prop, a, o) {
      if (a.listing_id) {
        if (activo(a.estado)) return { ok: true, estado: a.estado, mensaje: "El aviso ya estaba publicado." };
        return ponerAlDiaFR(prop, a);
      }
      return (await resolverFR(prop, a, o)) || crearFR(prop);
    }

    // ----- Metrocuadrado -----
    async function leerTransaccion(tx) {
      var r;
      try { r = await d.llamar("metrocuadrado-integracion/status/" + encodeURIComponent(tx), {}); } catch (_e) { return { que: "sin_respuesta" }; }
      var j = r.json || {};
      if (j.resourceId) return { que: "creado", codigo: String(j.resourceId) };
      var msgs = (Array.isArray(j.messageList) ? j.messageList : []).map(function (m) { return m && m.message; }).filter(Boolean).join(" ");
      if (Number(j.code) >= 400) return { que: "fallo", mensaje: msgs || "Metrocuadrado rechazó el aviso." };
      return { que: r.status < 300 ? "en_proceso" : "sin_respuesta" };
    }
    function creadoMC(id, codigo, tx) {
      return cerrar(id, "metrocuadrado", "publicado", null, "Publicado en Metrocuadrado. Código Metrocuadrado: " + codigo + (tx ? " Transaction ID: " + tx : "") + ". Puede tardar unas horas en verse.");
    }
    async function crearMC(prop) {
      var id = prop.id, tk = await sb.rpc("mc_create_ticket", { p_property_id: id }), r;
      if (tk.error) return cerrar(id, "metrocuadrado", "error", null, "No se pudo generar el permiso de publicación: " + tk.error.message);
      await anotarEnvio(id, "metrocuadrado", "Enviando el aviso. tx_previa=" + (prop.metro_transaction_id || "ninguna"));
      try { r = await d.llamar("metrocuadrado-integracion/publish", { propertyId: id, ticket: tk.data }); } catch (_e) { return sinConfirmar("metrocuadrado"); }
      var j = r.json;
      if (!j) return sinConfirmar("metrocuadrado");
      if (r.status < 300 && j.ok) {
        if (j.realEstateId) return creadoMC(id, j.realEstateId, j.transactionId);
        var msgs = (j.mensajes || []).join(" ");
        if (/rechaz/i.test(msgs)) return cerrar(id, "metrocuadrado", "error", null, "Metrocuadrado no aceptó el aviso: " + msgs.substring(0, 260));
        return cerrar(id, "metrocuadrado", "en_proceso", null, "Metrocuadrado recibió el aviso y lo está procesando.");
      }
      var e = j.error || (j.respuesta && (j.respuesta.errors ? [].concat(j.respuesta.errors).join(" ") : j.respuesta.message || j.respuesta.error)) || "";
      // Fallas de conexión entre servidores: no se sabe si el aviso alcanzó a entrar.
      if (!e || /sending request|connection|timed? ?out|network/i.test(e)) return sinConfirmar("metrocuadrado");
      return cerrar(id, "metrocuadrado", "error", null, String(e).substring(0, 300));
    }
    async function actualizarMC(id) {
      var r = null;
      try { r = await d.llamar("metrocuadrado-integracion/update", { propertyId: id }); } catch (_e) { /* se puede repetir sin duplicar */ }
      if (r && r.status < 300) return cerrar(id, "metrocuadrado", "activo", null, "Aviso actualizado en Metrocuadrado.");
      var j = (r && r.json) || {};
      return cerrar(id, "metrocuadrado", "error", null, "El aviso sigue publicado, pero no recibió los cambios: " + String(j.error || (j.respuesta && JSON.stringify(j.respuesta)) || "Metrocuadrado no respondió").substring(0, 250));
    }
    async function publicarMC(prop, a, o) {
      var fuera = prop.metro_status === "despublicado", tx = prop.metro_transaction_id || "", codigo = prop.metro_realestate_id || "";
      var enviando = a.estado === "enviando", dudoso = enviando || a.estado === "en_proceso" || /no aceptó el aviso/.test(a.mensaje);
      var txVieja = enviando && uno(/tx_previa=([\w-]+)/, a.mensaje) === (tx || "ninguna"); // el último envío no alcanzó a quedar guardado
      if (!fuera && tx && !txVieja && (dudoso || !codigo)) {
        var t = await leerTransaccion(tx);
        if (t.que === "creado") {
          if (t.codigo !== codigo) await sb.from("propiedades").update({ metro_realestate_id: t.codigo }).eq("id", prop.id);
          return creadoMC(prop.id, t.codigo, tx);
        }
        if (t.que !== "fallo") return { ok: false, estado: "en_proceso", mensaje: t.que === "en_proceso" ? "Metrocuadrado sigue procesando el aviso. Vuelve a revisar en unos minutos." : "No se pudo consultar el aviso en Metrocuadrado. Intenta de nuevo en unos minutos." };
        return crearMC(prop);
      }
      if (enviando && !o.forzar) return sinConfirmar("metrocuadrado");
      if (codigo && !fuera && !enviando) {
        if (activo(a.estado)) return { ok: true, estado: a.estado, mensaje: "El aviso ya estaba publicado." };
        return actualizarMC(prop.id);
      }
      return crearMC(prop);
    }

    // ----- Acciones por aviso -----
    var acciones = {
      publicar: async function (id, portal, o) {
        var x = await aviso(id, portal);
        if (portal === "fincaraiz") return publicarFR(x.prop, x.a, o);
        if (portal === "metrocuadrado") return publicarMC(x.prop, x.a, o);
        return cerrar(id, portal, "publicado_xml_feed", null, "Incluido en el feed de Proppit, que lo lee una vez al día.");
      },
      actualizar: async function (id, portal, o) {
        var x = await aviso(id, portal), a = x.a;
        if (portal === "fincaraiz") {
          if (!a.listing_id) return publicarFR(x.prop, a, Object.assign({ conCambios: true }, o));
          if (pausado(a.estado) && !o.reactivar) { // se enviará completo al reactivar
            return o.fotosCambiaron ? cerrar(id, portal, a.estado, a, "[fotos_pendientes] Aviso pausado. Los cambios se envían al reactivarlo.") : { ok: true, estado: a.estado, mensaje: "Aviso pausado. Los cambios se envían al reactivarlo." };
          }
          return enviarCambiosFR(x.prop, a, o);
        }
        if (portal === "metrocuadrado") {
          if (pausado(a.estado)) return { ok: true, estado: a.estado, mensaje: "Aviso pausado. Los cambios se envían al reactivarlo." };
          return x.prop.metro_realestate_id && x.prop.metro_status !== "despublicado" && a.estado !== "enviando" ? actualizarMC(id) : publicarMC(x.prop, a, o);
        }
        return { ok: true, estado: a.estado, mensaje: "Proppit toma los cambios en su próxima lectura diaria." };
      },
      // Se guardó en LoMaz Home pero no se envió: deja anotado lo que el aviso no puede deducir después.
      anotar: async function (id, portal, o) {
        var x = await aviso(id, portal), m = x.a.listing_id || x.a.task_id ? pendientesFR(x.prop, x.a, o).marcas : "";
        if (!m || m === marcas(x.a.mensaje)) return { ok: true, estado: x.a.estado, mensaje: "" };
        return cerrar(id, portal, x.a.estado, x.a, m + "Hay cambios guardados en LoMaz Home que no se enviaron.");
      },
      reactivar: async function (id, portal) { return acciones.publicar(id, portal, {}); },
      pausar: function (id, portal) { return apagar(id, portal, "pausado"); },
      retirar: function (id, portal) { return apagar(id, portal, "retirado"); }
    };
    async function apagar(id, portal, estado) {
      var x = await aviso(id, portal), a = x.a, r = null, verbo = estado === "pausado" ? "pausado" : "retirado";
      if (portal === "fincaraiz") {
        if (!a.listing_id && a.task_id) {
          var t = await leerTareaFR(a.task_id);
          if (t.que === "creado") { a.listing_id = t.listing_id; a.property_id = t.property_id; }
        }
        if (!a.listing_id) return { ok: false, estado: a.estado, mensaje: "Finca Raíz todavía no ha confirmado este aviso. Pulsa Revisar y vuelve a intentarlo." };
        try { r = await d.llamar("publicar-en-fincaraiz", { accion: "cambiar_estado", propiedad_id: id, listing_id: a.listing_id, estado: estado === "pausado" ? "INACTIVE" : "DELETED" }); } catch (_e) { /* se informa abajo */ }
        var j = r && r.json;
        if (j && (j.ok || j.status === "en_proceso")) return cerrar(id, portal, estado, estado === "pausado" ? a : null, "Aviso " + verbo + " en Finca Raíz.");
        return { ok: false, estado: a.estado, mensaje: "No quedó " + verbo + " en Finca Raíz: " + textoFR(j, "no respondió") };
      }
      if (portal === "metrocuadrado") {
        if (x.prop.metro_status !== "despublicado") { // pausado ya está fuera de Metrocuadrado
          if (!x.prop.metro_realestate_id) return { ok: false, estado: a.estado, mensaje: "Metrocuadrado todavía no ha confirmado este aviso. Pulsa Revisar y vuelve a intentarlo." };
          try { r = await d.llamar("metrocuadrado-integracion/unpublish", { propertyId: id }); } catch (_e) { /* se informa abajo */ }
          if (!r || r.status !== 200) return { ok: false, estado: a.estado, mensaje: "No quedó " + verbo + " en Metrocuadrado: " + String((r && r.json && (r.json.error || JSON.stringify(r.json))) || "no respondió").substring(0, 250) };
        }
        return cerrar(id, portal, estado, null, "Aviso " + verbo + " en Metrocuadrado.");
      }
      return cerrar(id, portal, estado, null, "Fuera del feed de Proppit.");
    }

    // tareas: [{id, negocio, portal, accion, opciones}]. Los portales van al mismo tiempo; dentro de
    // cada portal, primero la venta y luego el arriendo. Si una falla, las demás siguen.
    async function ejecutar(tareas, alCambiar) {
      var filas = {}, salida = [];
      function decir(t, r) { try { if (alCambiar) alCambiar(t, r); } catch (_e) { /* la pantalla no frena el envío */ } }
      tareas.forEach(function (t) { (filas[t.portal] = filas[t.portal] || []).push(t); });
      await Promise.all(Object.keys(filas).map(async function (portal) {
        for (var i = 0; i < filas[portal].length; i++) {
          var t = filas[portal][i], r;
          decir(t, { trabajando: true });
          try { r = await acciones[t.accion](t.id, t.portal, t.opciones || {}); }
          catch (e) { r = { ok: false, estado: "error", mensaje: (e && e.message) || String(e) }; }
          salida.push(Object.assign({ id: t.id, negocio: t.negocio, portal: t.portal, accion: t.accion }, r));
          decir(t, r);
        }
      }));
      return salida;
    }

    // ----- Los dos registros -----
    function comoPar(filas) {
      var p = {};
      (filas || []).forEach(function (f) { p[f.tipo_operacion === "arriendo" ? "arriendo" : "venta"] = f; });
      return p.venta && p.arriendo ? p : null;
    }
    async function leerPar(grupo) {
      var r = await sb.from("propiedades").select("*").eq("grupo_negocio", grupo);
      if (r.error) throw new Error("No se pudo leer la venta y el arriendo de este inmueble: " + r.error.message);
      return comoPar(r.data);
    }
    // Los dos registros entran en una sola orden: o quedan ambos o ninguno.
    async function crearPar(datos, grupo) {
      var filas = [datos.venta, datos.arriendo].map(function (x) { return Object.assign({}, x, { grupo_negocio: grupo }); });
      var r = await sb.from("propiedades").insert(filas).select();
      if (!r.error) return comoPar(r.data);
      if (/grupo_negocio/.test(r.error.message || "") && !/duplicate|unique/i.test(r.error.message)) throw new Error("Falta activar «Venta y arriendo» en la base de datos. No se guardó nada.");
      var ya = await leerPar(grupo).catch(function () { return null; }); // se perdió la respuesta del primer intento, pero sí quedó guardado
      if (ya) return ya;
      throw new Error(r.error.message);
    }
    async function guardarPar(par, datos) {
      var nuevo = {}, orden = ["venta", "arriendo"];
      for (var i = 0; i < 2; i++) {
        var n = orden[i], r = await sb.from("propiedades").update(datos[n]).eq("id", par[n].id).select().single();
        if (r.error || !r.data) throw new Error("No se guardó el registro de " + n + (i ? ". La venta sí quedó guardada; vuelve a guardar para completar" : ". No se cambió nada") + (r.error ? " (" + r.error.message + ")." : "."));
        nuevo[n] = r.data;
      }
      return nuevo;
    }
    async function avisosDe(par) {
      var filas = [];
      for (var n of ["venta", "arriendo"]) {
        if (!par[n]) continue;
        var h = await leerHistorial(par[n].id);
        Object.keys(PORTALES).forEach(function (p) { filas.push(Object.assign({ id: par[n].id, negocio: n }, estadoAviso(par[n], h, p))); });
      }
      return filas;
    }
    return { ejecutar: ejecutar, leerPar: leerPar, crearPar: crearPar, guardarPar: guardarPar, avisosDe: avisosDe };
  }

  // Qué hay que hacer en los portales cuando cambia el estado de uno o de los dos registros.
  function tareasPorEstado(par, estados, avisos) {
    var t = [];
    avisos.forEach(function (a) {
      var nuevo = estados[a.negocio];
      if (!nuevo || nuevo === par[a.negocio].estado) return;
      if (nuevo === "activa") { if (pausado(a.estado)) t.push({ id: a.id, negocio: a.negocio, portal: a.portal, accion: "reactivar" }); }
      else if (activo(a.estado) || a.estado === "en_proceso") t.push({ id: a.id, negocio: a.negocio, portal: a.portal, accion: "pausar" });
    });
    return t;
  }
  function nombreAviso(t) { return PORTALES[t.portal] + " · " + NEGOCIOS[t.negocio].toLowerCase(); }

  // ---------- Listados (Mis inmuebles y Catálogo) ----------
  // Marca en cada tarjeta cuál es su pareja. Si la columna aún no existe, el listado sigue igual que antes.
  async function marcarPares(sb, props) {
    try {
      var r = await sb.from("propiedades").select("id,grupo_negocio").not("grupo_negocio", "is", null);
      if (r.error) return;
      var grupo = {}, porGrupo = {};
      r.data.forEach(function (x) { grupo[x.id] = x.grupo_negocio; (porGrupo[x.grupo_negocio] = porGrupo[x.grupo_negocio] || []).push(x.id); });
      props.forEach(function (p) { if (grupo[p.id] && porGrupo[grupo[p.id]].length === 2) p._grupo = grupo[p.id]; });
    } catch (_e) { /* sin pares */ }
  }
  async function motorDePagina(sb) {
    var s = await sb.auth.getSession(), u = (s.data.session || {}).user || {};
    return crearMotor({ sb: sb, llamar: crearLlamar(sb), usuario: { id: u.id, email: u.email } });
  }
  // Devuelve {idRegistro: nuevoEstado} con lo que cambió, o null si la persona canceló o algo falló.
  async function cambiarEstadoTarjeta(o) {
    var motor = o.motor || (await motorDePagina(o.sb)), par = await motor.leerPar(o.prop._grupo);
    if (!par) throw new Error("No se encontró la venta o el arriendo de este inmueble.");
    var negocio = String(par.venta.id) === String(o.prop.id) ? "venta" : "arriendo", otro = negocio === "venta" ? "arriendo" : "venta";
    var estados = estadosTarjeta(o.nuevo, negocio, par[otro].estado);
    var tareas = tareasPorEstado(par, estados, await motor.avisosDe(par)), verbo = o.nuevo === "activa" ? "activar" : "pausar";
    var texto = estados[otro]
      ? "Este inmueble está en venta y en arriendo. Se va a " + verbo + " en los dos negocios."
      : "Solo se va a " + verbo + " la parte de " + negocio + ": la otra ya está " + par[otro].estado + ".";
    if (tareas.length) texto += "\n\nTambién se va a " + verbo + " en los portales:\n• " + tareas.map(nombreAviso).join("\n• ");
    if (!(await o.confirmar(texto + "\n\n¿Continuamos?"))) return null;
    var cambio = {};
    for (var n of Object.keys(estados)) {
      var r = await o.sb.from("propiedades").update({ estado: estados[n], updated_at: new Date().toISOString() }).eq("id", par[n].id);
      if (r.error) throw new Error("No se pudo cambiar el estado de la parte de " + n + ": " + r.error.message);
      cambio[par[n].id] = estados[n];
    }
    if (tareas.length) {
      o.avisar("Guardado en LoMaz Home. Actualizando los portales; puede tardar un par de minutos. No cierres esta página.");
      var malas = (await motor.ejecutar(tareas)).filter(function (x) { return !x.ok; });
      o.avisar(malas.length
        ? "LoMaz Home quedó al día, pero revisa estos avisos desde Editar:\n• " + malas.map(function (x) { return nombreAviso(x) + ": " + x.mensaje; }).join("\n• ")
        : "Listo: LoMaz Home y los portales quedaron al día.");
    }
    return cambio;
  }
  // Para eliminar o reasignar: los ids de los dos registros y los avisos que siguen vivos en portales.
  async function revisarPar(o) {
    var motor = o.motor || (await motorDePagina(o.sb)), par = await motor.leerPar(o.prop._grupo);
    if (!par) return { ids: [o.prop.id], vivos: [] };
    var vivos = (await motor.avisosDe(par)).filter(function (a) { return a.estado === "enviando" || a.estado === "en_proceso" || activo(a.estado) || (a.listing_id && !retirado(a.estado)); });
    return { ids: [par.venta.id, par.arriendo.id], vivos: vivos.map(nombreAviso) };
  }

  return {
    PAR: PAR, PORTALES: PORTALES, NEGOCIOS: NEGOCIOS, leerPrecio: leerPrecio, formatoPrecio: formatoPrecio, validarPrecios: validarPrecios,
    tituloPara: tituloPara, datosPar: datosPar, estadosPar: estadosPar, estadosTarjeta: estadosTarjeta, estadoConjunto: estadoConjunto,
    estadoAviso: estadoAviso, marcas: marcas, cambiosAlEditar: cambiosAlEditar, activo: activo, pausado: pausado, retirado: retirado, tareasPorEstado: tareasPorEstado, nombreAviso: nombreAviso,
    crearLlamar: crearLlamar, crearMotor: crearMotor, motorDePagina: motorDePagina, marcarPares: marcarPares, cambiarEstadoTarjeta: cambiarEstadoTarjeta, revisarPar: revisarPar
  };
});
