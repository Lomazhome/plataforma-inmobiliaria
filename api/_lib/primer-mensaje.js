// Primer mensaje al interesado por la línea de Lomi (301 344 0075), con una plantilla de Meta.
//
// Salomón aprobó el texto el 19 dic 2026. Sigue su regla del primer mensaje: saludo cordial,
// video del inmueble si lo hay y «¿entre semana o el fin de semana?», sin proponer día ni hora.
//
// Lo usa api/mensajeria-simulador.js de dos formas:
//   · { modo: "primer_mensaje", contacto_id }: una persona del equipo lo envía desde Contactos.
//   · Automático (api/_lib/primeros-auto.js, Salomón lo pidió el 21 dic 2026): sale solo con cada
//     lead nuevo; ahí se llama con { sistema: true } y, si el lead no trae inmueble enlazado, el
//     mensaje dice «el inmueble» y Lomi pregunta cuál fue cuando el cliente conteste.
// Aquí está solo la lógica, sin red, para probarla con dependencias falsas (tests/primer-mensaje.test.mjs).
//
// Plantillas (las crea Salomón en Meta; mientras no estén aprobadas, Meta no deja enviarlo):
//   · primer_mensaje_interesado_video: «Hola {{1}}, te saluda LoMaz Home. Recibimos tu mensaje por
//     {{2}} en {{3}}. ¿Te queda mejor visitarlo entre semana o el fin de semana?»
//     + botón «Ver el video» → https://youtu.be/{{1}}
//   · primer_mensaje_interesado: el mismo texto, sin botón (inmueble sin video).
//
// Reglas:
//   · Solo un usuario del equipo con el perfil activo.
//   · Solo interesados (no propietarios), con celular y con el inmueble identificado.
//   · Una sola vez por contacto: queda anotado en su historial con datos.aviso «primer_mensaje».
//   · Después de enviarlo se abre la conversación en la Bandeja con el inmueble ya puesto, para que
//     Lomi sepa de cuál le hablan cuando el cliente responda.
//   · Nunca se registran en los logs el teléfono, el texto ni el token.

const PLANTILLA = "primer_mensaje_interesado";
const PLANTILLA_VIDEO = "primer_mensaje_interesado_video";

const PORTALES = { metrocuadrado: "Metrocuadrado", fincaraiz: "Finca Raíz", ciencuadras: "Ciencuadras", properati: "Properati", marketplace: "Facebook Marketplace", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok" };
const FEMENINOS = /^(casa|oficina|bodega|finca|habitaci[oó]n|casa-lote|casalote|parcela|cabaña)/i;

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 120); }
function esUuid(v){ return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || "")); }
function fallo(http, mensaje, codigo){ return { ok: false, http: http, mensaje: mensaje, codigo: codigo || null }; }

// Celular colombiano de 10 dígitos (3xx) → 57 + número. Otro número internacional se deja igual.
function celular(t){
  const d = String(t || "").replace(/\D/g, "");
  if(/^3\d{9}$/.test(d)) return "57" + d;
  if(/^573\d{9}$/.test(d)) return d;
  return null;
}

// Id del video de YouTube a partir de cualquier forma de enlace (watch, youtu.be, shorts, embed).
function idYoutube(url){
  const u = String(url || "");
  const m = u.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
  return m ? m[1] : null;
}

function primerNombre(n){
  const p = limpio(n, 60).split(" ")[0] || "";
  if(!p || /\d|@/.test(p)) return "";
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

// «el apartamento en Mazurén», «la casa en Cota», «el inmueble».
function inmuebleEnFrase(p){
  const tipo = limpio(p && p.tipo_propiedad, 40).toLowerCase();
  const barrio = limpio(p && p.barrio, 60);
  const base = tipo ? (FEMENINOS.test(tipo) ? "la " : "el ") + tipo : "el inmueble";
  return barrio ? base + " en " + barrio : base;
}

function portalEnFrase(c){
  const k = String((c && c.canal) || "").toLowerCase().replace(/[^a-z]/g, "");
  return PORTALES[k] || "nuestra página";
}

function textoDe(nombre, inmueble, portal){
  return "Hola " + nombre + ", te saluda LoMaz Home. Recibimos tu mensaje por " + inmueble + " en " + portal + ".\n\n¿Te queda mejor visitarlo entre semana o el fin de semana?";
}

// dep: { repo, enviarWhatsapp(destino, salidas), ahora() }
// repo necesita: perfilActivo, contactoPorId, inmueble, avisoYaEnviado, conversacion,
// actualizarConversacion, guardarMensaje, anotarContacto.
function crearPrimerMensaje(dep){
  const repo = dep.repo;
  const ahora = dep.ahora || function(){ return new Date(); };

  return async function enviar(pedido){
    pedido = pedido || {};
    const sistema = pedido.sistema === true;
    const usuarioId = sistema ? null : pedido.usuarioId;
    if(!sistema && (!usuarioId || !(await repo.perfilActivo(usuarioId)))) return fallo(403, "Tu usuario no está activo en la plataforma.", "sin_permiso");
    if(!esUuid(pedido.contactoId)) return fallo(400, "Falta elegir el contacto.", "sin_contacto");

    const c = await repo.contactoPorId(pedido.contactoId);
    if(!c) return fallo(404, "No encontré ese contacto. Actualiza la página.", "no_existe");
    if(c.tipo === "propietario") return fallo(400, "Este mensaje es para interesados. A los propietarios los contacta Angélica primero.", "propietario");
    if(c.etapa === "perdido" || c.etapa === "cerrado") return fallo(400, "Este lead ya está cerrado o descartado.", "cerrado");
    const destino = celular(c.telefono);
    if(!destino) return fallo(400, "Este contacto no tiene un celular válido.", "sin_celular");
    if(!c.propiedad_id && !sistema) return fallo(400, "Falta saber por cuál inmueble preguntó. Ponlo en su ficha y vuelve a intentar.", "sin_inmueble");
    if(await repo.avisoYaEnviado(c.id, "primer_mensaje")) return fallo(409, "Ya se le envió el primer mensaje por la línea de Lomi.", "repetido");

    const p = c.propiedad_id ? await repo.inmueble(c.propiedad_id) : null;
    if(!p && !sistema) return fallo(404, "No encontré el inmueble de este lead.", "sin_ficha");

    const nombre = primerNombre(c.nombre) || "qué tal";
    const inmueble = inmuebleEnFrase(p);
    const portal = portalEnFrase(c);
    const video = p ? idYoutube(p.video_url) : null;
    const plantilla = video ? PLANTILLA_VIDEO : PLANTILLA;
    const salida = { tipo: "plantilla", nombre: plantilla, idioma: "es", parametros: [nombre, inmueble, portal] };
    if(video) salida.boton = video;

    let wamid = null;
    try{
      const ids = await dep.enviarWhatsapp(destino, [salida]);
      wamid = (Array.isArray(ids) && ids[0]) || null;
    }catch(e){
      const detalle = String(e && e.message || "");
      console.error("primer mensaje:", (detalle.match(/^WhatsApp \d{3}/) || ["error"])[0], (detalle.match(/"code":\s*(\d+)/) || [])[1] || "");
      if(/Faltan WA_/.test(detalle)) return fallo(503, "Falta configurar la línea de WhatsApp en Vercel (WA_PHONE_NUMBER_ID y WA_TOKEN).", "sin_configurar");
      if(/"code":\s*13200\d|template/i.test(detalle)) return fallo(409, "Meta todavía no aprobó este mensaje. Mientras tanto, usa «Escribirle».", "sin_aprobar");
      return fallo(502, "WhatsApp no dejó enviar el mensaje. Intenta de nuevo en un momento o usa «Escribirle».", "whatsapp");
    }

    // Ya salió: si falla guardarlo, no se devuelve error (reintentar lo enviaría dos veces).
    const texto = textoDe(nombre, inmueble, portal) + (video ? "\n\n[Botón: Ver el video]" : "");
    let aviso = null, conversacionId = null;
    try{
      await repo.anotarContacto(c.id, sistema ? "Lomi le escribió el primer mensaje por WhatsApp (automático)." : "Se le envió el primer mensaje por la línea de Lomi (WhatsApp).",
        { aviso: "primer_mensaje", plantilla: plantilla, propiedad_id: p ? String(p.id) : null, por: sistema ? "auto" : usuarioId, wamid: wamid });
      const conv = await repo.conversacion("whatsapp", destino, limpio(c.nombre, 80) || null);
      conversacionId = conv && conv.id;
      if(conv){
        const cambios = { ultimo_mensaje_at: ahora().toISOString() };
        if(!conv.contacto_id) cambios.contacto_id = c.id;
        if(!conv.propiedad_actual_id && p) cambios.propiedad_actual_id = Number(p.id);
        await repo.actualizarConversacion(conv.id, cambios);
        await repo.guardarMensaje({ conversacion_id: conv.id, direccion: "salida", tipo: "plantilla", contenido: texto, procesado: true, herramienta_usada: sistema ? "auto:primer_mensaje" : "equipo:" + usuarioId });
      }
    }catch(e){
      console.error("primer mensaje guardar:", e && e.message ? String(e.message).split(":")[0] : "error");
      aviso = "El mensaje salió por WhatsApp, pero no quedó guardado en la Bandeja.";
    }
    return { ok: true, http: 200, plantilla: plantilla, texto: texto, conversacion_id: conversacionId, aviso: aviso, wamid: wamid };
  };
}

module.exports = { crearPrimerMensaje, idYoutube, inmuebleEnFrase, portalEnFrase, primerNombre, celular, textoDe, PLANTILLA, PLANTILLA_VIDEO };
