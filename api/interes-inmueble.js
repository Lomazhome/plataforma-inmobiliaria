// Formulario «¿Te interesa este inmueble?» de la ficha pública (lomaz-interes.js).
//
// Qué hace, en orden:
//   1. Revisa los datos (nombre y apellido, correo, teléfono y casilla de autorización).
//   2. Guarda a la persona en Contactos igual que Lomi: si ese teléfono ya estaba, completa esa
//      misma ficha y suma el inmueble a sus intereses; si no, crea el contacto a nombre del
//      asesor responsable del inmueble y con la prueba de la autorización (Ley 1581).
//   3. Responde al visitante y le avisa al asesor (api/_lib/aviso-asesor.js).
//
// Variables en Vercel: SUPABASE_SERVICE_KEY. El WhatsApp al asesor lo manda Lomi cuando atiende al cliente.

const { crearRepositorio } = require("./_lib/supabase-servidor.js");
const { crearAviso, enviarCorreoReal } = require("./_lib/aviso-asesor.js");
const whatsapp = require("./_lib/canales/whatsapp.js");

let waitUntil = null;
try{ waitUntil = require("@vercel/functions").waitUntil; }catch(e){ waitUntil = null; }

// Identifica exactamente el texto que la persona aceptó. Si cambia el texto de la casilla en
// lomaz-interes.js, sube la versión aquí (y la de la política, cuando cambie).
const CONSENT_VERSION = "ficha-inmueble-v1 · política v5-2026-12-12";
const CANAL = "ficha_propiedad";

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
      req.on("data", function(c){ t += c; if(t.length > 20000) req.destroy(); });
      req.on("end", function(){ resolver(t); });
      req.on("error", function(){ resolver(""); });
      req.on("close", function(){ resolver(t); });
    });
  }
  try{ return JSON.parse(crudo || "{}"); }catch(e){ return null; }
}

function corto(v, n){ const t = String(v === null || v === undefined ? "" : v).replace(/\s+/g, " ").trim().slice(0, n); return t || null; }

// Devuelve { datos } o { campo, mensaje } con el primer problema. Las mismas reglas que el formulario.
function validar(c){
  const nombre = corto(c.nombre, 100) || "";
  if(!/^[\p{L}\p{M}'’.\-]{2,}( [\p{L}\p{M}'’.\-]+)+$/u.test(nombre)) return { campo: "nombre", mensaje: "Escribe tu nombre y tu apellido." };
  const email = (corto(c.email, 254) || "").toLowerCase();
  if(!/^[^\s@<>"'&,;]+@[^\s@<>"'&,;]+\.[^\s@<>"'&,;.]{2,}$/.test(email)) return { campo: "email", mensaje: "Revisa tu correo: parece incompleto." };
  const escrito = corto(c.telefono, 30) || "", digitos = escrito.replace(/\D/g, "");
  const valido = /^\+?[\d\s().-]+$/.test(escrito) &&
    (/^\+(?!57)/.test(escrito) ? digitos.length >= 8 && digitos.length <= 15 : /^(57)?[36]\d{9}$/.test(digitos));
  if(!valido) return { campo: "telefono", mensaje: "Revisa tu teléfono: debe tener 10 dígitos. Si es de otro país, escríbelo con + y el código del país." };
  if(c.consent !== true) return { campo: "consent", mensaje: "Para enviar, autoriza el tratamiento de tus datos." };
  const propiedad = Number(c.propiedad_id);
  if(!Number.isInteger(propiedad) || propiedad <= 0) return { campo: "propiedad", mensaje: "No reconocimos el inmueble. Recarga la página." };
  return { datos: { nombre: nombre, email: email, telefono: digitos, propiedad_id: propiedad } };
}

async function guardar(repo, d, ficha, origen, ahora){
  const arriendo = ficha.tipo_negocio === "arriendo";
  const existente = await repo.contactoPorTelefono(d.telefono);
  const id = await repo.guardarContacto({
    nombre: d.nombre, telefono: d.telefono, email: d.email,
    tipo: arriendo ? "inquilino" : "comprador", negocio: arriendo ? "arriendo" : "venta",
    mensaje: "Le interesa: " + (ficha.titulo || "inmueble " + ficha.id),
    // Si ya existía no se le cambia el inmueble de la ficha: este se suma a sus intereses.
    propiedad_id: existente ? null : String(ficha.id),
    zonas_interes: ficha.barrio || null, tipo_inmueble_interes: ficha.tipo_propiedad || null,
    asesor_id: ficha.asesor_id || null, canal: CANAL,
    fuente: corto(origen.fuente, 40) || "web", campana: corto(origen.campana, 200), anuncio: corto(origen.anuncio, 200),
    utm_source: corto(origen.utm_source, 200), utm_medium: corto(origen.utm_medium, 200),
    utm_campaign: corto(origen.utm_campaign, 200), utm_content: corto(origen.utm_content, 200),
    pagina_origen: corto(origen.pagina, 300),
    consent_at: ahora.toISOString(), consent_version: CONSENT_VERSION, consent_canal: CANAL,
    consent_pagina: corto(origen.pagina, 300)
  });
  if(!id) throw new Error("El contacto no quedó guardado");
  if(existente){
    if(existente.tipo !== "propietario") await repo.actualizarContacto(id, { propiedad_id: String(ficha.id) }, "propiedad_id=is.null");
    if(ficha.asesor_id) await repo.actualizarContacto(id, { asesor_id: ficha.asesor_id }, "asesor_id=is.null");
    await repo.anotarContacto(id, "Dejó sus datos en la ficha de «" + (ficha.titulo || "inmueble " + ficha.id) + "»: " + d.nombre + " · " + d.email,
      { propiedad_id: String(ficha.id), consent_version: CONSENT_VERSION });
  }
  await repo.registrarInteres(id, ficha.id, CANAL);
  return id;
}

function dependenciasReales(){
  const clave = process.env.SUPABASE_SERVICE_KEY;
  if(!clave) throw new Error("Falta SUPABASE_SERVICE_KEY en Vercel.");
  const repo = crearRepositorio(clave);
  // La línea de Lomi (301 344 0075) no tiene la plantilla «nuevo_contacto_web»: el WhatsApp al asesor
  // sale cuando Lomi atiende al cliente (aviso-lomi.js o primeros-auto.js). Aquí solo va el correo,
  // salvo que se configure en Vercel otra plantilla aprobada (WA_PLANTILLA_CONTACTO).
  const plantilla = String(process.env.WA_PLANTILLA_CONTACTO || "").trim();
  return { repo: repo, avisar: crearAviso({ repo: repo, enviarWhatsapp: plantilla ? whatsapp.crearEnvio() : null, enviarCorreo: enviarCorreoReal(clave), plantilla: plantilla || undefined }) };
}

// Se arma así para que las pruebas puedan pasar dependencias falsas.
function crearManejador(opciones){
  opciones = opciones || {};
  const obtener = opciones.dependencias || dependenciasReales;
  const enSegundoPlano = opciones.enSegundoPlano !== undefined ? opciones.enSegundoPlano : waitUntil;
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
    if(!cuerpo || typeof cuerpo !== "object") return responder(res, 400, { ok: false, mensaje: "No pudimos leer tus datos." });
    if(cuerpo.lh_dejar_vacio) return responder(res, 200, { ok: true }); // campo trampa: solo lo llenan los robots

    const v = validar(cuerpo);
    if(!v.datos) return responder(res, 422, { ok: false, campo: v.campo, mensaje: v.mensaje });

    try{
      const dep = obtener();
      const ficha = await dep.repo.inmueble(v.datos.propiedad_id);
      if(!ficha || ficha.estado !== "activa") return responder(res, 404, { ok: false, campo: "propiedad", mensaje: "Este inmueble ya no está disponible." });
      const id = await guardar(dep.repo, v.datos, ficha, cuerpo.origen && typeof cuerpo.origen === "object" ? cuerpo.origen : {}, ahora());

      // Desde aquí los datos ya están a salvo: si el aviso falla, el visitante no se entera.
      const trabajo = Promise.resolve(dep.avisar(id, v.datos, ficha)).catch(function(e){ console.error("interes-inmueble aviso:", e && e.message); });
      if(enSegundoPlano) enSegundoPlano(trabajo); else await trabajo;
      return responder(res, 200, { ok: true });
    }catch(e){
      console.error("interes-inmueble:", e && e.message);
      return responder(res, 500, { ok: false, mensaje: "No pudimos enviar tus datos. Inténtalo de nuevo o escríbenos por WhatsApp." });
    }
  };
}

module.exports = crearManejador();
module.exports.crearManejador = crearManejador;
module.exports.validar = validar;
module.exports.CONSENT_VERSION = CONSENT_VERSION;
