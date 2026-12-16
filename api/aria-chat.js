// Chat ARIA de la página web (lomaz-nav.js).
//
// Qué hace, en orden:
//   1. Guarda cada conversación en chat_conversaciones (una fila por visita), SIN datos de
//      contacto: correos y teléfonos se cambian por [correo] y [teléfono], y el nombre que dio
//      la persona por [nombre]. Así el equipo puede ver qué pregunta la gente sin guardar a nadie.
//   2. Si la persona dejó sus datos y dijo «sí» a la autorización (Ley 1581), la guarda en
//      Contactos igual que los demás formularios: si ese teléfono ya estaba, completa esa ficha;
//      si no, crea el contacto. En su historial queda la conversación completa con ARIA.
//
// Variables en Vercel: SUPABASE_SERVICE_KEY.

const { crearRepositorio } = require("./_lib/supabase-servidor.js");

// Identifica exactamente el texto que la persona aceptó en el chat (ver TEXTO_AUTORIZACION en
// lomaz-nav.js). Si cambia ese texto, sube la versión aquí (y la de la política, cuando cambie).
const CONSENT_VERSION = "chat-aria-v1 · política v5-2026-12-12";
const CANAL = "chat_aria";
const MAX_MENSAJES = 80;

function responder(res, http, cuerpo){
  res.statusCode = http;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(cuerpo));
}

async function leerCuerpo(req){
  if(req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  let crudo = typeof req.body === "string" ? req.body : (Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "");
  if(!crudo){
    crudo = await new Promise(function(resolver){
      let t = "";
      req.on("data", function(c){ t += c; if(t.length > 100000) req.destroy(); });
      req.on("end", function(){ resolver(t); });
      req.on("error", function(){ resolver(""); });
      req.on("close", function(){ resolver(t); });
    });
  }
  try{ return JSON.parse(crudo || "{}"); }catch(e){ return null; }
}

function corto(v, n){ const t = String(v === null || v === undefined ? "" : v).replace(/\s+/g, " ").trim().slice(0, n); return t || null; }
function texto(v, n){ return String(v === null || v === undefined ? "" : v).replace(/<[^>]*>/g, "").replace(/[ \t]+/g, " ").trim().slice(0, n); }
function escaparRegex(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

// Quita lo que identifica a la persona: correos, teléfonos (7 o más dígitos) y su nombre.
function anonimizar(t, nombre){
  let s = String(t || "")
    .replace(/[^\s@<>,;:()]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[correo]")
    .replace(/\+?\d[\d\s().-]{5,}\d/g, function(m){ return m.replace(/\D/g, "").length >= 7 ? "[teléfono]" : m; });
  String(nombre || "").split(/\s+/).filter(function(p){ return p.length >= 3; }).forEach(function(p){
    s = s.replace(new RegExp("(^|[^\\p{L}])" + escaparRegex(p) + "(?=$|[^\\p{L}])", "giu"), "$1[nombre]");
  });
  return s;
}

// Devuelve la lista de mensajes limpia, o null si no sirve.
function leerMensajes(lista){
  if(!Array.isArray(lista)) return null;
  const limpios = lista.slice(-MAX_MENSAJES).map(function(m){
    if(!m || typeof m !== "object") return null;
    const de = m.de === "aria" ? "aria" : (m.de === "cliente" ? "cliente" : null);
    const t = texto(m.texto, 1500);
    if(!de || !t) return null;
    const ts = Number(m.ts);
    return { de: de, texto: t, ts: isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : null };
  }).filter(Boolean);
  return limpios.length ? limpios : null;
}

// Datos de la persona. Devuelve { datos } o { campo, mensaje }.
function validarLead(l){
  if(!l || typeof l !== "object") return { campo: "lead", mensaje: "Faltan tus datos." };
  if(l.consentimiento !== true) return { campo: "consent", mensaje: "Sin autorización no guardamos tus datos." };
  const nombre = corto(l.nombre, 100) || "";
  if(!/^[\p{L}\p{M}'’.\-]{2,}( [\p{L}\p{M}'’.\-]+)*$/u.test(nombre)) return { campo: "nombre", mensaje: "Revisa tu nombre." };
  const email = (corto(l.email, 254) || "").toLowerCase();
  if(email && !/^[^\s@<>"'&,;]+@[^\s@<>"'&,;]+\.[^\s@<>"'&,;.]{2,}$/.test(email)) return { campo: "email", mensaje: "Revisa tu correo." };
  const tel = String(l.whatsapp || "").replace(/\D/g, "").replace(/^57(\d{10})$/, "$1");
  if(!/^3\d{9}$/.test(tel)) return { campo: "whatsapp", mensaje: "Revisa tu WhatsApp: 10 dígitos y empieza por 3." };
  const intencion = ["venta", "compra", "arriendo"].indexOf(l.intencion) >= 0 ? l.intencion : null;
  const entero = function(v, max){ const n = parseInt(v, 10); return isFinite(n) && n > 0 && n <= max ? n : null; };
  return { datos: {
    nombre: nombre, email: email || null, telefono: tel, intencion: intencion,
    zona: corto(l.zona, 80), tipo_inmueble: corto(l.tipo_inmueble, 40),
    habitaciones: entero(l.habitaciones, 30), m2: entero(l.area_m2, 100000),
    detalle: corto(l.precio_esperado || l.presupuesto_aprox, 200),
    propietario: l.propietario === true,
    ocupacion: corto(l.ocupacion, 60), franja_visita: corto(l.franja_visita, 60)
  } };
}

// Qué es la persona en Contactos según lo que dijo en el chat.
function tipoYNegocio(d){
  if(d.intencion === "venta") return { tipo: "propietario", negocio: "venta" };
  if(d.intencion === "compra") return { tipo: "comprador", negocio: "venta" };
  if(d.intencion === "arriendo") return d.propietario ? { tipo: "propietario", negocio: "arriendo" } : { tipo: "inquilino", negocio: "arriendo" };
  return { tipo: "otro", negocio: null };
}

function resumen(d){
  const q = { venta: "Quiere vender", compra: "Quiere comprar", arriendo: d.propietario ? "Quiere arrendar su inmueble" : "Busca en arriendo" }[d.intencion] || "Escribió en el chat";
  return [q, d.tipo_inmueble, d.zona ? "en " + d.zona : null].filter(Boolean).join(" ") + (d.detalle ? ". Dijo: «" + d.detalle + "»" : "")
    + (d.ocupacion ? ". Ocupación: " + d.ocupacion : "") + (d.franja_visita ? ". Visita: " + d.franja_visita : "");
}

// Propietario que pasó por el camino de captación del chat: queda con la próxima acción para hoy,
// así sale en «Para hoy» de Contactos y en el resumen de la mañana.
const SIN_VISITA = "Sin visita por ahora";
function proximaAccion(d, tn, ahora){
  if(tn.tipo !== "propietario" || !d.franja_visita) return {};
  const hoy = new Date(ahora.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  const accion = d.franja_visita === SIN_VISITA
    ? "Enviarle el Diagnóstico LO MÁS (aún no quiere visita)"
    : "Confirmar visita de captación · prefiere " + d.franja_visita;
  return { proxima_accion: accion.slice(0, 200), proxima_fecha: hoy };
}

async function guardarConversacion(repo, sesion, mensajes, pagina, nombre){
  const anonimos = mensajes.map(function(m){ return { de: m.de, texto: anonimizar(m.texto, nombre), ts: m.ts }; });
  await repo.guardarChatWeb(sesion, anonimos, pagina);
}

async function guardarContacto(repo, d, mensajes, origen, sesion, ahora){
  const tn = tipoYNegocio(d), pagina = corto(origen.pagina, 300);
  const comprador = tn.tipo !== "propietario";
  const id = await repo.guardarContacto(Object.assign({
    nombre: d.nombre, telefono: d.telefono, email: d.email,
    tipo: tn.tipo, negocio: tn.negocio, mensaje: resumen(d),
    zona: comprador ? null : d.zona, zonas_interes: comprador ? d.zona : null,
    tipo_inmueble: comprador ? null : d.tipo_inmueble, tipo_inmueble_interes: comprador ? d.tipo_inmueble : null,
    habitaciones: comprador ? null : d.habitaciones, habitaciones_min: comprador ? d.habitaciones : null,
    m2: comprador ? null : d.m2,
    canal: CANAL, fuente: corto(origen.fuente, 40) || "web",
    campana: corto(origen.campana, 200), anuncio: corto(origen.anuncio, 200),
    utm_source: corto(origen.utm_source, 200), utm_medium: corto(origen.utm_medium, 200),
    utm_campaign: corto(origen.utm_campaign, 200), utm_content: corto(origen.utm_content, 200),
    pagina_origen: pagina,
    consent_at: ahora.toISOString(), consent_version: CONSENT_VERSION, consent_canal: CANAL, consent_pagina: pagina
  }, proximaAccion(d, tn, ahora)));
  if(!id) throw new Error("El contacto no quedó guardado");
  await repo.anotarContacto(id, "Conversación con ARIA en la página web (" + mensajes.length + " mensajes). " + resumen(d),
    { canal: CANAL, sesion: sesion, consent_version: CONSENT_VERSION, mensajes: mensajes });
  return id;
}

function dependenciasReales(){
  const clave = process.env.SUPABASE_SERVICE_KEY;
  if(!clave) throw new Error("Falta SUPABASE_SERVICE_KEY en Vercel.");
  return { repo: crearRepositorio(clave) };
}

// Se arma así para que las pruebas puedan pasar dependencias falsas.
function crearManejador(opciones){
  opciones = opciones || {};
  const obtener = opciones.dependencias || dependenciasReales;
  const ahora = opciones.ahora || function(){ return new Date(); };

  return async function manejador(req, res){
    if(req.method !== "POST") return responder(res, 405, { ok: false, mensaje: "Método no permitido." });
    // Solo se acepta desde el mismo sitio.
    const origenHttp = req.headers && req.headers.origin;
    if(origenHttp){
      let host = ""; try{ host = new URL(origenHttp).host; }catch(e){}
      if(host !== (req.headers["x-forwarded-host"] || req.headers.host)) return responder(res, 403, { ok: false, mensaje: "Origen no permitido." });
    }
    const cuerpo = await leerCuerpo(req);
    if(!cuerpo || typeof cuerpo !== "object") return responder(res, 400, { ok: false, mensaje: "No pudimos leer el chat." });

    const sesion = String(cuerpo.sesion || "");
    if(!/^[A-Za-z0-9-]{8,64}$/.test(sesion)) return responder(res, 400, { ok: false, mensaje: "Sesión no válida." });
    const mensajes = leerMensajes(cuerpo.mensajes);
    if(!mensajes) return responder(res, 400, { ok: false, mensaje: "No hay mensajes." });
    const origen = cuerpo.origen && typeof cuerpo.origen === "object" ? cuerpo.origen : {};

    let lead = null;
    if(cuerpo.lead){
      const v = validarLead(cuerpo.lead);
      if(!v.datos) return responder(res, 422, { ok: false, campo: v.campo, mensaje: v.mensaje });
      lead = v.datos;
    }

    try{
      const dep = obtener();
      await guardarConversacion(dep.repo, sesion, mensajes, corto(origen.pagina, 300), (lead && lead.nombre) || corto(cuerpo.ocultar, 100));
      let contacto = false;
      if(lead){ await guardarContacto(dep.repo, lead, mensajes, origen, sesion, ahora()); contacto = true; }
      return responder(res, 200, { ok: true, contacto: contacto });
    }catch(e){
      console.error("aria-chat:", e && e.message);
      return responder(res, 500, { ok: false, mensaje: "No pudimos guardar el chat." });
    }
  };
}

module.exports = crearManejador();
module.exports.crearManejador = crearManejador;
module.exports.validarLead = validarLead;
module.exports.anonimizar = anonimizar;
module.exports.tipoYNegocio = tipoYNegocio;
module.exports.proximaAccion = proximaAccion;
module.exports.CONSENT_VERSION = CONSENT_VERSION;
