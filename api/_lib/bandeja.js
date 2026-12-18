// Bandeja del panel (bandeja.html): el equipo contesta desde el panel las conversaciones de
// WhatsApp que llegan por la línea de Lomi (WhatsApp Cloud API de Meta).
//
// Aquí está solo la lógica del envío, sin red ni Vercel, para poder probarla con dependencias
// falsas (tests/bandeja.test.mjs). La usa api/mensajeria-simulador.js con { modo: "bandeja_enviar" }.
//
// Reglas:
//   · Solo un usuario del equipo con el perfil activo puede enviar.
//   · Solo conversaciones de WhatsApp (Messenger e Instagram aún no se contestan desde aquí).
//   · Regla de las 24 horas de WhatsApp: un texto libre solo sale si el cliente escribió en las
//     últimas 24 horas. Fuera de ese plazo, Meta solo acepta plantillas aprobadas.
//   · El mensaje se guarda en msj_mensajes con herramienta_usada «equipo:<id del usuario>», para
//     saber que lo escribió una persona y no Lomi.
//   · Al contestar una persona, la conversación queda en manos del equipo (atendido_por «humano»)
//     y Lomi deja de responder ahí hasta que alguien la devuelva.
//   · Nunca se registra en los logs el texto del mensaje ni el token.

const VENTANA_MS = 24 * 60 * 60 * 1000;
const MAX_TEXTO = 4096; // lo máximo que acepta WhatsApp en un mensaje de texto

const NOTA_VENTANA = "Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo deja escribirle con un mensaje aprobado.";

function aFecha(v){
  if(v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

// ¿Todavía se le puede escribir texto libre? (último mensaje del cliente hace menos de 24 horas)
function dentroDeVentana(ultimaEntradaAt, ahora){
  const ultima = aFecha(ultimaEntradaAt);
  if(!ultima) return false;
  const t = (aFecha(ahora) || new Date()).getTime();
  return t - ultima.getTime() < VENTANA_MS;
}

function esUuid(v){ return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || "")); }

function fallo(http, mensaje, codigo){ return { ok: false, http: http, mensaje: mensaje, codigo: codigo || null }; }

// dep: { repo, enviarWhatsapp(destino, salidas), ahora() }
// repo necesita: perfilActivo, conversacionPorId, ultimaEntrada, guardarMensaje, actualizarConversacion.
function crearEnvioEquipo(dep){
  const repo = dep.repo;
  const enviarWhatsapp = dep.enviarWhatsapp;
  const ahora = dep.ahora || function(){ return new Date(); };

  return async function enviar(pedido){
    pedido = pedido || {};
    const usuarioId = pedido.usuarioId;
    if(!usuarioId || !(await repo.perfilActivo(usuarioId))) return fallo(403, "Tu usuario no está activo en la plataforma.", "sin_permiso");

    const texto = String(pedido.texto === null || pedido.texto === undefined ? "" : pedido.texto).trim();
    if(!texto) return fallo(400, "Escribe el mensaje antes de enviarlo.", "vacio");
    if(texto.length > MAX_TEXTO) return fallo(400, "El mensaje es muy largo. WhatsApp acepta hasta 4.096 letras.", "muy_largo");

    if(!esUuid(pedido.conversacionId)) return fallo(400, "Falta elegir la conversación.", "sin_conversacion");
    const conv = await repo.conversacionPorId(pedido.conversacionId);
    if(!conv) return fallo(404, "No encontré esa conversación. Actualiza la página.", "no_existe");
    if(conv.canal !== "whatsapp") return fallo(400, "Por ahora desde la bandeja solo se puede contestar por WhatsApp.", "otro_canal");

    const ultima = await repo.ultimaEntrada(conv.id);
    if(!dentroDeVentana(ultima && ultima.created_at, ahora())) return fallo(409, NOTA_VENTANA, "fuera_de_ventana");

    try{
      await enviarWhatsapp(conv.id_externo, [{ tipo: "texto", texto: texto }]);
    }catch(e){
      const detalle = String(e && e.message || "");
      // Solo el código de error, nunca el mensaje ni el token.
      console.error("bandeja envío:", (detalle.match(/^WhatsApp \d{3}/) || ["error"])[0], (detalle.match(/"code":\s*(\d+)/) || [])[1] || "");
      if(/Faltan WA_/.test(detalle)) return fallo(503, "Falta configurar la línea de WhatsApp en Vercel (WA_PHONE_NUMBER_ID y WA_TOKEN).", "sin_configurar");
      if(/131047|re-engagement/i.test(detalle)) return fallo(409, NOTA_VENTANA, "fuera_de_ventana");
      return fallo(502, "WhatsApp no dejó enviar el mensaje. Intenta de nuevo en un momento.", "whatsapp");
    }

    // El mensaje ya salió: si falla guardarlo, no se devuelve error (reintentar lo enviaría dos veces).
    const momento = ahora().toISOString();
    let guardado = null, conversacion = null, aviso = null;
    try{
      guardado = await repo.guardarMensaje({
        conversacion_id: conv.id, direccion: "salida", tipo: "texto", contenido: texto,
        procesado: true, herramienta_usada: "equipo:" + usuarioId
      });
      conversacion = await repo.actualizarConversacion(conv.id, { atendido_por: "humano", estado: "humano", ultimo_mensaje_at: momento });
    }catch(e){
      console.error("bandeja guardar:", e && e.message ? String(e.message).split(":")[0] : "error");
      aviso = "El mensaje salió por WhatsApp, pero no quedó guardado en la bandeja.";
    }
    return { ok: true, http: 200, guardado: guardado, conversacion: conversacion, aviso: aviso };
  };
}

module.exports = { crearEnvioEquipo: crearEnvioEquipo, dentroDeVentana: dentroDeVentana, VENTANA_MS: VENTANA_MS, MAX_TEXTO: MAX_TEXTO, NOTA_VENTANA: NOTA_VENTANA };
