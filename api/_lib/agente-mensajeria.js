// Núcleo de Lomi, el agente de mensajería de LoMaz Home.
//
// Es el mismo «cerebro» para todos los canales (WhatsApp, Messenger, Instagram y el
// simulador del panel): recibe un mensaje ya traducido por el adaptador del canal,
// decide qué responder con Claude y el inventario, y devuelve las «salidas» (textos,
// fotos o botones) para que el adaptador las envíe.
//
// Las reglas importantes NO dependen de que Claude «se acuerde»: se verifican aquí.
//   · La dirección, las coordenadas y la comisión nunca llegan al modelo.
//   · Ningún precio sale si no está en el inventario o lo dijo el cliente.
//   · Solo se escriben enlaces de lomazhome.com; fotos y video los manda el código.
//   · Máximo 4 fotos y 1 video por respuesta; la búsqueda devuelve máximo 3 candidatos.
//   · En WhatsApp el contacto se crea en Contactos (CRM) desde el primer mensaje, con el
//     nombre del perfil, el celular y el inmueble, marcado «Sin autorización». Si ese
//     celular ya estaba en Contactos, la conversación se enlaza a ese mismo contacto.
//   · Cada inmueble por el que pregunta se suma a sus intereses (contacto_intereses): si
//     pregunta por otro, no se reemplaza el anterior, quedan los dos.
//   · La autorización, el nombre que da el cliente y el paso a un asesor siguen exigiendo
//     «Autorizo». Si toca «No autorizo», el contacto que creó Lomi se borra.
//   · En modo «humano» Lomi no responde.
//   · Mensajes seguidos en pocos segundos se responden una sola vez.
//
// Uso: const agente = crearAgente({ repo, claude }); const r = await agente.atender(entrada);

const T = require("./textos-lomi.js");

const MAX_RONDAS = 6;
const MAX_FOTOS = 4;
const MAX_CANDIDATOS = 3;
const MAX_CORRECCIONES = 30;
const MAX_MENSAJES_SALIDA = 1; // Salomón, 23 dic 2026: un solo párrafo por respuesta, no varios mensajes seguidos

/* ============================== Utilidades ============================== */

function sinTildes(t){ return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
function palabras(t){ return sinTildes(t).split(/[^a-z0-9ñ]+/).filter(function(p){ return p.length >= 3; }); }
function num(v){ if(v === null || v === undefined || v === "") return null; const n = Number(String(v).replace(/[^\d.-]/g, "")); return isFinite(n) && n > 0 ? n : null; }
function miles(n){ return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }

function precioTexto(n, negocio){
  if(!n) return null;
  if(negocio !== "arriendo" && n >= 1000000){
    const m = n / 1000000;
    return "$" + (Number.isInteger(m) ? miles(m) : String(Math.round(m * 10) / 10).replace(".", ",")) + " millones";
  }
  return "$" + miles(n);
}

function areaDe(p){ return num(p.area_construida) || num(p.m2_construccion) || num(p.area_privada) || num(p.area_total); }
function comoTexto(v){ return v === null || v === undefined ? "" : (typeof v === "string" ? v : JSON.stringify(v)); }
// Palabras que no sirven para reconocer un inmueble por su nombre.
const PALABRAS_VACIAS = ["apartamento", "apto", "casa", "local", "lote", "finca", "apartaestudio", "venta", "arriendo", "vendo", "arrienda", "los", "las", "del", "con", "para", "por", "que", "una", "uno", "este", "ese", "esa", "barrio", "bogota", "inmueble", "publicacion", "edificio", "conjunto", "torre", "habitaciones", "alcobas"];
function referencia(p){ return p.codigo_interno ? String(p.codigo_interno).replace(/^REF\s*/i, "") : "LH-" + p.id; }
function paginaDe(p){ return T.SITIO + "/propiedad-publica.html?id=" + p.id; }
function admin(p){ return num(p.precio_admin) || num(p.administracion); }
function listaFotos(p){
  let f = p.fotos;
  if(typeof f === "string"){ try{ f = JSON.parse(f); }catch(e){ f = f.split(","); } }
  return (Array.isArray(f) ? f : []).map(function(x){ return typeof x === "string" ? x.trim() : (x && x.url) || ""; }).filter(function(u){ return /^https:\/\//.test(u); });
}

// Lo que el modelo sabe de un inmueble. Lista blanca de campos: nada más sale de aquí.
function fichaParaModelo(p){
  const f = {
    ref: referencia(p), id: p.id, titulo: p.titulo, negocio: p.tipo_negocio, tipo: p.tipo_propiedad, subtipo: p.subtipo,
    barrio: p.barrio, ciudad: p.ciudad,
    precio: precioTexto(num(p.precio), p.tipo_negocio),
    administracion: admin(p) ? precioTexto(admin(p), "arriendo") : null,
    precio_negociable: p.precio_negociable === true ? "sí" : (p.precio_negociable === false ? "no" : null),
    area_m2: areaDe(p),
    habitaciones: p.habitaciones, banos: p.banos,
    garajes: p.garajes !== null && p.garajes !== undefined ? p.garajes : p.parqueaderos,
    estrato: p.estrato, piso: p.piso, antiguedad: p.antiguedad || p.edad_inmueble, deposito: p.deposito,
    acepta_mascotas: p.acepta_mascotas === true ? "sí" : (p.acepta_mascotas === false ? "no" : null),
    amenidades: p.amenidades, caracteristicas: p.caracteristicas,
    descripcion: p.descripcion ? String(p.descripcion).slice(0, 700) : null,
    tiene_video: p.video_url ? "sí" : "no",
    fotos_disponibles: listaFotos(p).length,
    pagina: paginaDe(p)
  };
  Object.keys(f).forEach(function(k){
    const v = f[k];
    if(v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete f[k];
  });
  return f;
}

// Montos que aparecen en un texto, en pesos: «$480 millones», «$2.600.000», «320 mil».
function montos(texto){
  const salida = [];
  const re = /(\$\s?)?(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)\s*(millones|millón|millon|mil\b)?/gi;
  let m;
  while((m = re.exec(String(texto || "")))){
    const signo = !!m[1], unidad = (m[3] || "").toLowerCase(), conPuntos = /\.\d{3}/.test(m[2]);
    let n = Number(m[2].replace(/\./g, "").replace(",", "."));
    if(/^mill/.test(unidad)) n *= 1000000;
    else if(unidad === "mil") n *= 1000;
    if(!signo && !unidad && !(conPuntos && n >= 100000)) continue; // «3 habitaciones», «85 m²» no son plata
    if(n >= 10000) salida.push(n);
  }
  return salida;
}

// Cifras que escribe el cliente («te ofrezco 430», «como de 2,5»): se aceptan en pesos, miles o millones.
function montosCliente(texto){
  const salida = montos(texto);
  (String(texto || "").match(/\d+(?:[.,]\d+)*/g) || []).forEach(function(c){
    const n = Number(/\.\d{3}/.test(c) ? c.replace(/\./g, "").replace(",", ".") : c.replace(",", "."));
    if(isFinite(n) && n > 0) salida.push(n, n * 1000, n * 1000000);
  });
  return salida;
}

function montoPermitido(n, permitidos){
  return permitidos.some(function(p){ return Math.abs(p - n) <= Math.max(1000, p * 0.005); });
}

// Deja el texto en formato de chat: *negrita*, sin encabezados, sin enlaces ajenos.
function formatoChat(texto){
  let t = String(texto || "");
  t = t.replace(/\*\*([^*]+)\*\*/g, "*$1*").replace(/__([^_]+)__/g, "_$1_");
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  t = t.replace(/(?:https?:\/\/|www\.)[^\s)]+/gi, function(url){
    return /^(?:https?:\/\/)?(?:www\.)?lomazhome\.com(?:[\/?#]|$)/i.test(url) ? url : "";
  });
  // Dominios sin «http» (youtube.com/…, bit.ly/…); los correos se respetan.
  t = t.replace(/(?<![@\w.\/-])(?:[a-z0-9-]+\.)+(?:com|co|net|org|io|me|be|ly|tv)(?:\/[^\s)]*)?/gi, function(dom){
    return /^(?:www\.)?lomazhome\.com(?:\/|$)/i.test(dom) ? dom : "";
  });
  t = t.replace(/\(\s*\)/g, "").replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

function partirEnMensajes(texto){
  const partes = texto.split(/\n\s*\n/).map(function(p){ return p.trim(); }).filter(Boolean);
  if(partes.length <= MAX_MENSAJES_SALIDA) return partes;
  return partes.slice(0, MAX_MENSAJES_SALIDA - 1).concat([partes.slice(MAX_MENSAJES_SALIDA - 1).join("\n\n")]);
}

function similitud(a, b){
  const A = new Set(palabras(a)), B = new Set(palabras(b));
  if(!A.size || !B.size) return 0;
  let comun = 0;
  A.forEach(function(x){ if(B.has(x)) comun++; });
  return comun / (A.size + B.size - comun);
}

// Las correcciones del equipo más parecidas al mensaje actual (máximo 30).
function elegirCorrecciones(lista, texto){
  const puntuadas = (lista || []).map(function(c, i){ return { c: c, s: similitud(c.mensaje_cliente, texto), i: i }; });
  const parecidas = puntuadas.filter(function(x){ return x.s > 0; }).sort(function(a, b){ return b.s - a.s || a.i - b.i; });
  let elegidas = parecidas.slice(0, MAX_CORRECCIONES);
  if(elegidas.length < 5){
    puntuadas.forEach(function(x){ if(elegidas.length < 5 && elegidas.indexOf(x) < 0) elegidas.push(x); });
  }
  return elegidas.map(function(x){ return x.c; });
}

// Referencia o enlace del inmueble escrito por el cliente: «REF LH-042», «lh 42», «propiedad-publica.html?id=42».
function idEnTexto(texto, inventario){
  const t = String(texto || "");
  const url = t.match(/propiedad(?:-publica)?\.html\?id=(\d+)/i);
  if(url) return Number(url[1]);
  const codigo = (inventario || []).find(function(p){
    if(!p.codigo_interno) return false;
    const c = sinTildes(String(p.codigo_interno).replace(/^REF\s*/i, "")).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return c && new RegExp("(^|[^a-z0-9])" + c + "($|[^a-z0-9])").test(sinTildes(t));
  });
  if(codigo) return codigo.id;
  const lh = t.match(/\bLH[\s-]?0*(\d{1,6})\b/i);
  return lh ? Number(lh[1]) : null;
}

function respuestaAutorizacion(texto){
  const t = sinTildes(texto).trim();
  if(/^no,?\s+(lo\s+)?(autorizo|acepto)\b/.test(t)) return "no_autorizo";
  if(/^(si,?\s*)?(lo\s+)?(autorizo|acepto)\b/.test(t)) return "autorizo";
  return null;
}

/* ============================== Herramientas para Claude ============================== */

// Respuesta automática de otro negocio (su saludo de WhatsApp Business) justo después de nuestro
// primer mensaje: no es el cliente hablando, así que Lomi no le contesta. Caso real del 21 dic 2026.
const AUTORESPUESTA = /(te responderemos|responderemos (a la )?(brevedad|pronto|lo antes)|mensaje autom[aá]tico|respuesta autom[aá]tica|horario de atenci[oó]n|bienvenid[oa](\(a\))? a |gracias por (contactarnos|comunicarte con nosotros|escribirnos))/i;
function esAutorespuesta(pendientes, historial, ahoraMs){
  const textos = (pendientes || []).map(function(m){ return String(m.contenido || ""); });
  if(!textos.length || !textos.every(function(t){ return AUTORESPUESTA.test(t); })) return false;
  const salidas = (historial || []).filter(function(m){ return m.direccion === "salida"; });
  const ultima = salidas[salidas.length - 1];
  if(!ultima || ultima.tipo !== "plantilla") return false;
  if(salidas.some(function(m){ return m.tipo !== "plantilla"; })) return false; // ya hubo conversación
  return ahoraMs - new Date(ultima.created_at).getTime() <= 3 * 60 * 1000;
}

const HERRAMIENTAS = [
  {
    name: "buscar_inmuebles",
    description: "Busca en el inventario activo de LoMaz Home los inmuebles que coinciden con el nombre o las características que da el cliente, SOLO para identificar cuál vio. Devuelve máximo 3 candidatos con nombre, barrio, habitaciones y precio. Nunca uses el resultado como catálogo.",
    input_schema: { type: "object", properties: {
      nombre: { type: "string", description: "Nombre con el que el cliente se refiere al inmueble: nombre del apartamento, conjunto o edificio, o palabras del título de la publicación." },
      negocio: { type: "string", enum: ["venta", "arriendo"] },
      tipo: { type: "string", description: "apartamento, casa, apartaestudio, local, lote, finca…" },
      barrio: { type: "string" },
      habitaciones: { type: "integer" },
      banos: { type: "integer" },
      area_aprox: { type: "number", description: "Área en m² que menciona el cliente." },
      precio_aprox: { type: "number", description: "Precio que menciona el cliente, en pesos (450 millones = 450000000)." }
    } }
  },
  {
    name: "detalle_inmueble",
    description: "Trae los datos de un inmueble del inventario (por el id que devolvió buscar_inmuebles, o por la referencia o enlace que escribió el cliente) y lo fija como inmueble actual de la conversación. No incluye la dirección exacta.",
    input_schema: { type: "object", properties: { id: { type: "string", description: "Id del inmueble." } }, required: ["id"] }
  },
  {
    name: "enviar_video",
    description: "Envía al cliente el video de YouTube del inmueble. Si no tiene video, envía hasta 4 fotos y el enlace a la ficha. Úsalo solo cuando el cliente pide video, fotos o «verlo».",
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }
  },
  {
    name: "enviar_fotos",
    description: "Envía hasta 4 fotos del inmueble y el enlace a la ficha. Solo cuando el cliente pide fotos.",
    input_schema: { type: "object", properties: { id: { type: "string" }, cantidad: { type: "integer", minimum: 1, maximum: 4 } }, required: ["id"] }
  },
  {
    name: "enviar_ficha",
    description: "Envía el enlace de la página del inmueble en lomazhome.com, donde se descarga la ficha técnica en PDF.",
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }
  },
  {
    name: "pedir_autorizacion",
    description: "Envía al cliente el texto legal de autorización de datos con los botones «Autorizo» y «No autorizo». Obligatorio antes de pedir el nombre, guardar el contacto o pasar la solicitud a un asesor. Después de usarla, no escribas nada más: espera la respuesta del cliente.",
    input_schema: { type: "object", properties: { tipo: { type: "string", enum: ["interesado", "propietario"] } }, required: ["tipo"] }
  },
  {
    name: "guardar_contacto",
    description: "Guarda o actualiza al cliente en Contactos (CRM). Solo funciona si el cliente ya autorizó.",
    input_schema: { type: "object", properties: {
      tipo: { type: "string", enum: ["comprador", "inquilino", "propietario", "otro"] },
      nombre: { type: "string" },
      email: { type: "string" },
      negocio: { type: "string", enum: ["venta", "arriendo", "ambos"] },
      zonas_interes: { type: "string" },
      presupuesto_max: { type: "number" },
      habitaciones_min: { type: "integer" },
      tipo_inmueble: { type: "string", description: "Para propietarios: tipo de su inmueble." },
      zona: { type: "string", description: "Para propietarios: barrio de su inmueble." },
      nota: { type: "string", description: "Oferta, preferencia de visita u otro dato útil para el asesor." }
    }, required: ["tipo", "nombre"] }
  },
  {
    name: "pasar_a_humano",
    description: "Pasa la conversación al equipo: negociación u oferta, el cliente pide una persona, falta un dato y el cliente quiere que lo comuniques, propietario, visita, o cliente molesto. Desde ahí Lomi deja de responder.",
    input_schema: { type: "object", properties: {
      motivo: { type: "string", enum: ["negociacion", "persona", "dato_faltante", "propietario", "visita", "molesto", "otro"] },
      resumen: { type: "string", description: "Dos líneas para el asesor." }
    }, required: ["motivo", "resumen"] }
  },
  {
    name: "registrar_interes_no_inmueble",
    description: "Marca la conversación cuando no es interés en un inmueble: proveedor, spam, publicidad o tema ajeno.",
    input_schema: { type: "object", properties: { tipo: { type: "string", enum: ["proveedor", "spam", "ajeno"] }, nota: { type: "string" } }, required: ["tipo"] }
  }
];

/* ============================== El agente ============================== */

function crearAgente(dep){
  const repo = dep.repo, claude = dep.claude;
  const esperar = dep.esperar || function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  const ahora = dep.ahora || function(){ return new Date(); };

  async function atender(entrada){
    const conv0 = await repo.conversacion(entrada.canal, entrada.idExterno, entrada.nombre);
    const contenido = entrada.tipo === "boton" ? (entrada.botonTitulo || entrada.botonId || "") : (entrada.texto || "");
    const guardado = await repo.guardarMensaje({
      conversacion_id: conv0.id, direccion: "entrada",
      tipo: entrada.tipo === "boton" ? "botones" : (["texto", "audio", "imagen"].indexOf(entrada.tipo) >= 0 ? entrada.tipo : (entrada.tipo ? "otro" : "texto")),
      contenido: (entrada.tipo === "boton" ? "[botón:" + (entrada.botonId || "") + "] " : "") + contenido,
      id_externo_mensaje: entrada.idMensaje || null
    });
    if(!guardado) return { duplicado: true, salidas: [] };

    const cambiosIniciales = { ultimo_mensaje_at: ahora().toISOString() };
    if(entrada.nombre && !conv0.nombre) cambiosIniciales.nombre = entrada.nombre;
    if(entrada.referral && !conv0.referral_json) cambiosIniciales.referral_json = entrada.referral;
    await repo.actualizarConversacion(conv0.id, cambiosIniciales);

    // Mensajes seguidos: se espera un momento y solo responde la llamada del último.
    const config = await repo.config();
    const espera = entrada.esperaMs !== undefined ? entrada.esperaMs : (config.espera_agrupar_ms !== undefined ? config.espera_agrupar_ms : 3500);
    if(espera > 0){
      await esperar(espera);
      const ultima = await repo.ultimaEntrada(conv0.id);
      if(ultima && ultima.id !== guardado.id) return { agrupado: true, salidas: [] };
    }

    const conv = await repo.conversacionPorId(conv0.id);
    const pendientes = await repo.entradasPendientes(conv.id);
    const idsPendientes = pendientes.map(function(m){ return m.id; });
    await repo.marcarProcesados(idsPendientes);

    if(conv.atendido_por === "humano") return { humano: true, salidas: [], conversacion: conv };
    if(pendientes.length && pendientes.every(function(m){ return AUTORESPUESTA.test(String(m.contenido || "")); }) &&
       esAutorespuesta(pendientes, await repo.historial(conv.id, 10), ahora().getTime())) return { autorespuesta: true, salidas: [], conversacion: conv };

    const res = await responder(conv, pendientes, entrada, config);
    // El CRM nunca frena la respuesta al cliente: si falla, queda la alerta y se reintenta en el siguiente mensaje.
    try{ await sincronizarContacto(conv, pendientes, entrada, res); }
    catch(e){ res.alertas.push("contacto_no_sincronizado"); console.error("lomi contacto:", e && e.message); }
    for(let i = 0; i < res.salidas.length; i++){
      const s = res.salidas[i];
      await repo.guardarMensaje({
        conversacion_id: conv.id, direccion: "salida", procesado: true,
        tipo: s.tipo === "imagen" ? "imagen" : (s.tipo === "botones" ? "botones" : "texto"),
        contenido: s.texto || s.pie || null, media_url: s.url || null,
        herramienta_usada: res.herramientas.join(",") || null
      });
    }
    const actualizada = await repo.actualizarConversacion(conv.id, res.cambios);
    return { salidas: res.salidas, herramientas: res.herramientas, alertas: res.alertas, conversacion: actualizada || Object.assign({}, conv, res.cambios) };
  }

  // Mantiene al cliente de WhatsApp en Contactos (CRM): lo crea en el primer mensaje, lo
  // enlaza si ese celular ya existía y le actualiza el inmueble por el que pregunta.
  async function sincronizarContacto(conv, pendientes, entrada, res){
    if(conv.canal !== "whatsapp") return;
    const cambios = res.cambios, datos = cambios.datos || (cambios.datos = Object.assign({}, conv.datos || {}));
    const propiedad = ("propiedad_actual_id" in cambios ? cambios.propiedad_actual_id : conv.propiedad_actual_id) || null;
    let contactoId = cambios.contacto_id || conv.contacto_id || null;

    // «No autorizo»: se cumple lo que dice el mensaje fijo (no queda registro comercial).
    if(res.herramientas.indexOf("registro_no_autorizo") >= 0){
      if(contactoId && datos.contacto_auto){
        await repo.borrarContactoSinAutorizacion(contactoId);
        cambios.contacto_id = null;
        delete datos.contacto_auto; delete datos.contacto_propiedad;
      }else if(contactoId){
        await repo.anotarContacto(contactoId, "No autorizó el tratamiento de datos en el chat con Lomi");
      }
      datos.sin_registro = true;
      return;
    }

    // Lo acaba de guardar guardar_contacto en este turno (con autorización).
    if(cambios.contacto_id && cambios.contacto_id !== conv.contacto_id){
      delete datos.sin_registro;
      datos.contacto_propiedad = propiedad;
      return;
    }
    if(datos.sin_registro && !contactoId) return;                                   // dijo «No autorizo»
    if(datos.no_inmueble === "spam" || datos.no_inmueble === "proveedor") return;   // no es un cliente

    const ficha = propiedad ? await repo.inmueble(propiedad) : null;

    if(!contactoId){
      const existente = await repo.contactoPorTelefono(conv.id_externo);
      const referral = conv.referral_json || entrada.referral || null;
      const primer = (pendientes.find(function(m){ return m.direccion === "entrada" && m.contenido; }) || {}).contenido || entrada.texto || "";
      contactoId = await repo.guardarContacto({
        nombre: conv.nombre || entrada.nombre || ("WhatsApp " + conv.id_externo), telefono: conv.id_externo,
        tipo: ficha && ficha.tipo_negocio === "arriendo" ? "inquilino" : "comprador", negocio: ficha ? ficha.tipo_negocio : null,
        // Si el contacto ya existía no se le cambia el inmueble de la ficha: el nuevo va a sus intereses.
        propiedad_id: propiedad && !existente ? String(propiedad) : null,
        fuente: "whatsapp", canal: "chat_lomi", campana: datos.campana || (referral && referral.headline) || null,
        anuncio: referral && referral.ad_id ? String(referral.ad_id) : null,
        mensaje: String(primer).replace(/^\[botón:[^\]]*\]\s*/, "").slice(0, 1000) || null,
        asesor_id: ficha ? ficha.asesor_id || null : null
      });
      if(!contactoId) return;
      cambios.contacto_id = contactoId;
      if(!existente) datos.contacto_auto = true; // lo creó Lomi: el nombre es el del perfil de WhatsApp
      if(propiedad){
        if(existente){
          await repo.actualizarContacto(contactoId, { propiedad_id: String(propiedad) }, "propiedad_id=is.null");
          await repo.anotarContacto(contactoId, "Preguntó por «" + ((ficha && ficha.titulo) || "inmueble " + propiedad) + "» en el chat con Lomi", { propiedad_id: String(propiedad) });
        }
        await repo.registrarInteres(contactoId, propiedad);
      }
      datos.contacto_propiedad = propiedad;
      return;
    }

    // Ya tiene contacto: si ahora pregunta por otro inmueble, se SUMA a sus intereses.
    // El inmueble de la ficha solo se llena si estaba vacío; nunca se reemplaza.
    if(propiedad && String(propiedad) !== String(datos.contacto_propiedad || "")){
      const c = { propiedad_id: String(propiedad) };
      if(ficha && ficha.tipo_negocio) c.negocio = ficha.tipo_negocio;
      if(datos.contacto_auto && !datos.nombre && ficha) c.tipo = ficha.tipo_negocio === "arriendo" ? "inquilino" : "comprador";
      await repo.actualizarContacto(contactoId, c, "propiedad_id=is.null");
      if(ficha && ficha.asesor_id) await repo.actualizarContacto(contactoId, { asesor_id: ficha.asesor_id }, "asesor_id=is.null");
      await repo.registrarInteres(contactoId, propiedad);
      await repo.anotarContacto(contactoId, (datos.contacto_propiedad ? "También preguntó por «" : "Preguntó por «") + ((ficha && ficha.titulo) || "inmueble " + propiedad) + "» en el chat con Lomi", { propiedad_id: String(propiedad) });
      datos.contacto_propiedad = propiedad;
    }
  }

  async function responder(conv, pendientes, entrada, config){
    const mensajesFijos = Object.assign({}, T.MENSAJES, config.mensajes || {});
    T.MENSAJES_LEGALES.forEach(function(k){ mensajesFijos[k] = T.MENSAJES[k]; }); // los textos legales no se cambian desde el panel
    const salidas = [], herramientas = [], alertas = [];
    const datos = Object.assign({}, conv.datos || {});
    const consentimientos = Object.assign({}, conv.consentimientos || {});
    const cambios = { datos: datos, consentimientos: consentimientos };
    let propiedadActual = conv.propiedad_actual_id || null;

    // Aviso de privacidad: si en este turno se pide la autorización, va dentro de ese mismo mensaje
    // con botones; si no, sale corto al principio (ver ponerAvisoSiFalta). Un solo aviso por conversación.
    let avisoPendiente = !conv.aviso_enviado_at;
    function marcarAviso(){
      cambios.aviso_enviado_at = ahora().toISOString();
      datos.aviso_version = T.VERSION_TEXTO.aviso;
      avisoPendiente = false;
    }
    function ponerAvisoSiFalta(){
      if(!avisoPendiente) return;
      salidas.unshift({ tipo: "texto", texto: mensajesFijos.aviso });
      marcarAviso();
    }
    function mensajeAutorizacion(tipo){
      const conAviso = avisoPendiente;
      const texto = conAviso ? mensajesFijos.autorizacion_con_aviso : mensajesFijos["autorizacion_" + tipo];
      datos.autorizacion_version = T.VERSION_TEXTO[tipo] + (conAviso ? " · " + T.VERSION_TEXTO.aviso : "");
      if(conAviso) marcarAviso();
      return { tipo: "botones", texto: texto, botones: T.BOTONES_AUTORIZACION, legal: true };
    }

    // Texto del cliente en este turno (si mandó varios seguidos, van juntos).
    const textos = pendientes.filter(function(m){ return m.tipo === "texto" || m.tipo === "imagen" || m.tipo === "botones"; })
      .map(function(m){ return String(m.contenido || "").replace(/^\[botón:[^\]]*\]\s*/, ""); }).filter(Boolean);
    let textoCliente = textos.join("\n");

    // Respuesta a la autorización de datos: la registra el código, no Claude.
    const pendienteTipo = datos.autorizacion_pendiente;
    let decision = null;
    if(pendienteTipo){
      if(entrada.tipo === "boton" && (entrada.botonId === "autorizo" || entrada.botonId === "no_autorizo")) decision = entrada.botonId;
      else decision = respuestaAutorizacion(textoCliente);
      // Un «sí» o «no» a secas solo cuenta si lo último que se le envió fue la pregunta de autorización.
      const seco = sinTildes(textoCliente).trim().replace(/[.!¡\s]+$/g, "");
      if(!decision && (seco === "si" || seco === "no")){
        const enviados = (await repo.historial(conv.id, 8)).filter(function(m){ return m.direccion === "salida"; });
        const ultimo = enviados[enviados.length - 1];
        if(ultimo && String(ultimo.contenido || "").indexOf(T.PREGUNTA_AUTORIZACION) >= 0) decision = seco === "si" ? "autorizo" : "no_autorizo";
      }
    }
    if(decision){
      consentimientos[pendienteTipo] = {
        estado: decision, at: ahora().toISOString(), mensaje: entrada.idMensaje || null,
        version: datos.autorizacion_version || T.VERSION_TEXTO[pendienteTipo], politica: T.POLITICA_VERSION || config.politica_version || null
      };
      delete datos.autorizacion_pendiente;
      delete datos.autorizacion_version;
      if(decision === "no_autorizo"){
        salidas.push({ tipo: "texto", texto: mensajesFijos.no_autorizo });
        cambios.estado = propiedadActual ? "informando" : "filtrando";
        return { salidas: salidas, herramientas: ["registro_no_autorizo"], alertas: alertas, cambios: cambios };
      }
      textoCliente = "[El cliente tocó «Autorizo» en la autorización de datos (" + pendienteTipo + "). Continúa: si falta, pídele su nombre.]";
    }

    if(!textoCliente){
      salidas.push({ tipo: "texto", texto: mensajesFijos.solo_texto });
      ponerAvisoSiFalta();
      return { salidas: salidas, herramientas: [], alertas: alertas, cambios: cambios };
    }

    // Pistas 1 y 2: anuncio registrado, referencia o enlace del inmueble.
    let inventario = null;
    async function inventarioActivo(){ if(!inventario) inventario = (await repo.inventario()) || []; return inventario; }
    const referral = conv.referral_json || entrada.referral || null;
    if(!propiedadActual && referral && referral.ad_id){
      const anuncio = await repo.anuncio(conv.canal, String(referral.ad_id));
      if(anuncio){ propiedadActual = anuncio.propiedad_id; datos.campana = anuncio.campana || datos.campana; }
    }
    const idEscrito = idEnTexto(textoCliente, await inventarioActivo()) || (referral && idEnTexto(referral.ref || "", inventario));
    if(idEscrito) propiedadActual = idEscrito;

    // Lead de un portal cuyo aviso no está en el inventario (p. ej. «Apartaestudio en Arriendo, El Redil»):
    // Lomi no debe preguntarle al cliente qué inmueble es, porque el cliente ya lo dijo en el portal.
    let avisoPortal = null;
    if(!propiedadActual && conv.contacto_id && repo.contactoPorId){
      try{
        const ct = await repo.contactoPorId(conv.contacto_id);
        const m = ct && /^Aviso de ([^:]{2,40}):\s*([^·]{3,200})/.exec(String(ct.notas || ""));
        if(m) avisoPortal = { portal: m[1].trim(), texto: m[2].trim() };
      }catch(e){ avisoPortal = null; }
    }

    let fichaActual = null;
    if(propiedadActual){
      const p = await repo.inmueble(propiedadActual);
      if(p && p.estado === "activa") fichaActual = p;
      else { propiedadActual = null; datos.inmueble_no_disponible = idEscrito || null; }
    }

    // Montos que Lomi puede decir: los del inventario que vio y los que escribió el cliente.
    const permitidos = [];
    function permitirPreciosDe(p){ [num(p.precio), admin(p)].forEach(function(n){ if(n) permitidos.push(n); }); }
    if(fichaActual) permitirPreciosDe(fichaActual);
    const historial = (await repo.historial(conv.id, 20)).filter(function(m){ return pendientes.every(function(p){ return p.id !== m.id; }); });
    historial.concat(pendientes).forEach(function(m){ if(m.direccion === "entrada") montosCliente(m.contenido).forEach(function(n){ permitidos.push(n); }); });

    function propiedadDe(idTexto){
      const id = idEnTexto(String(idTexto), inventario) || num(idTexto);
      return (inventario || []).find(function(p){ return Number(p.id) === Number(id); }) || null;
    }

    let fotosEnviadas = 0, videosEnviados = 0, finTurno = false;

    async function ejecutar(nombre, args){
      herramientas.push(nombre);
      await inventarioActivo();
      if(nombre === "buscar_inmuebles"){
        const barrio = sinTildes(args.barrio), tipo = sinTildes(args.tipo);
        const buscadas = palabras(args.nombre).filter(function(w){ return PALABRAS_VACIAS.indexOf(w) < 0; });
        const candidatos = inventario.map(function(p){
          let puntos = 0;
          if(buscadas.length){
            const enTitulo = sinTildes([p.titulo, p.barrio, p.codigo_interno].map(comoTexto).join(" "));
            const enTexto = sinTildes([p.subtipo, p.descripcion, p.caracteristicas, p.amenidades].map(comoTexto).join(" "));
            const t = buscadas.filter(function(w){ return enTitulo.indexOf(w) >= 0; }).length;
            const d = buscadas.filter(function(w){ return enTitulo.indexOf(w) < 0 && enTexto.indexOf(w) >= 0; }).length;
            if(!t && !d) return null;
            puntos += 3 * t + d;
          }
          if(args.negocio){ if(p.tipo_negocio !== args.negocio) return null; puntos += 1; }
          if(tipo){ if(sinTildes([p.tipo_propiedad, p.subtipo, p.titulo].join(" ")).indexOf(tipo) < 0) return null; puntos += 1; }
          if(barrio){
            const b = sinTildes(p.barrio + " " + p.titulo);
            if(b.indexOf(barrio) >= 0 || barrio.indexOf(sinTildes(p.barrio)) >= 0) puntos += 3;
            else if(palabras(barrio).some(function(w){ return b.indexOf(w) >= 0; })) puntos += 2;
            else return null;
          }
          if(args.habitaciones){ if(Number(p.habitaciones) === Number(args.habitaciones)) puntos += 2; else if(Math.abs(Number(p.habitaciones) - args.habitaciones) > 1) return null; }
          if(args.banos && num(p.banos)){ if(Number(p.banos) === Number(args.banos)) puntos += 1; else if(Math.abs(Number(p.banos) - args.banos) > 1) return null; }
          const area = areaDe(p);
          if(args.area_aprox && area){ const ra = Math.abs(area - args.area_aprox) / args.area_aprox; if(ra > 0.2) return null; puntos += ra < 0.06 ? 2 : 1; }
          const precio = num(p.precio);
          if(args.precio_aprox && precio){ const r = Math.abs(precio - args.precio_aprox) / args.precio_aprox; if(r > 0.25) return null; puntos += r < 0.08 ? 2 : 1; }
          return { p: p, puntos: puntos };
        }).filter(Boolean).sort(function(a, b){ return b.puntos - a.puntos; }).slice(0, MAX_CANDIDATOS);
        candidatos.forEach(function(c){ permitirPreciosDe(c.p); });
        return { candidatos: candidatos.map(function(c){
          return { id: c.p.id, nombre: c.p.titulo, tipo: c.p.tipo_propiedad, negocio: c.p.tipo_negocio, barrio: c.p.barrio, habitaciones: c.p.habitaciones, area_m2: areaDe(c.p), precio: precioTexto(num(c.p.precio), c.p.tipo_negocio) };
        }), nota: candidatos.length ? "Para confirmar cuál vio, nómbralo por su nombre o por barrio, habitaciones y precio. No menciones referencias ni códigos, ni pongas enlaces o fotos." : "No hay coincidencias en el inventario activo. Dilo y pide otro dato que recuerde (nombre, barrio, habitaciones, precio) o remite a lomazhome.com." };
      }

      if(["detalle_inmueble", "enviar_video", "enviar_fotos", "enviar_ficha"].indexOf(nombre) >= 0){
        const p = propiedadDe(args.id);
        if(!p) return { ok: false, motivo: "Ese inmueble no está en el inventario activo (puede estar cerrado). Dilo y remite a lomazhome.com." };
        propiedadActual = p.id; fichaActual = p; permitirPreciosDe(p);
        if(nombre === "detalle_inmueble") return fichaParaModelo(p);
        if(nombre === "enviar_ficha"){
          salidas.push({ tipo: "texto", texto: "Ficha completa y fotos: " + paginaDe(p) });
          return { ok: true, enviado: "enlace a la ficha" };
        }
        if(nombre === "enviar_video" && p.video_url && videosEnviados < 1){
          videosEnviados++;
          salidas.push({ tipo: "texto", texto: String(p.video_url) });
          return { ok: true, enviado: "video de YouTube" };
        }
        const fotos = listaFotos(p);
        const cupo = Math.max(0, Math.min(MAX_FOTOS - fotosEnviadas, Number(args.cantidad) || MAX_FOTOS, MAX_FOTOS));
        const elegidas = fotos.slice(0, cupo);
        elegidas.forEach(function(url){ salidas.push({ tipo: "imagen", url: String(url) }); });
        fotosEnviadas += elegidas.length;
        salidas.push({ tipo: "texto", texto: "Ficha completa y fotos: " + paginaDe(p) });
        return { ok: true, enviado: (nombre === "enviar_video" ? "no tiene video; " : "") + elegidas.length + " fotos y el enlace a la ficha" };
      }

      if(nombre === "pedir_autorizacion"){
        const tipo = args.tipo === "propietario" ? "propietario" : "interesado";
        if(consentimientos[tipo] && consentimientos[tipo].estado === "autorizo") return { ok: true, ya_autorizado: true };
        datos.autorizacion_pendiente = tipo;
        salidas.push(mensajeAutorizacion(tipo));
        finTurno = true;
        return { ok: true, enviado: "texto de autorización con botones" };
      }

      if(nombre === "guardar_contacto"){
        const tipoAut = args.tipo === "propietario" ? "propietario" : "interesado";
        const c = consentimientos[tipoAut];
        if(!c || c.estado !== "autorizo") return { ok: false, motivo: "El cliente no ha autorizado. Usa primero pedir_autorizacion con tipo «" + tipoAut + "»." };
        if(!args.nombre || String(args.nombre).trim().length < 2) return { ok: false, motivo: "Falta el nombre del cliente." };
        datos.nombre = String(args.nombre).trim();
        if(conv.canal === "simulador") return { ok: true, simulado: true, nota: "Simulador: no se guardó en Contactos." };
        // El contacto ya existe (Lomi lo creó en el primer mensaje o ya estaba en el CRM):
        // se completa esa misma ficha con lo que el cliente dio y con la prueba de la autorización.
        if(conv.contacto_id){
          const nuevos = {};
          if(datos.contacto_auto){ nuevos.nombre = datos.nombre; nuevos.tipo = args.tipo; if(args.nota) nuevos.notas = String(args.nota).slice(0, 1000); }
          const negocio = args.negocio || (fichaActual ? fichaActual.tipo_negocio : null);
          if(negocio) nuevos.negocio = negocio;
          if(args.zonas_interes) nuevos.zonas_interes = args.zonas_interes;
          if(args.presupuesto_max) nuevos.presupuesto_max = args.presupuesto_max;
          if(args.habitaciones_min) nuevos.habitaciones_min = args.habitaciones_min;
          if(tipoAut === "propietario"){ if(args.tipo_inmueble) nuevos.tipo_inmueble = args.tipo_inmueble; if(args.zona) nuevos.zona = args.zona; }
          await repo.actualizarContacto(conv.contacto_id, nuevos);
          if(args.email) await repo.actualizarContacto(conv.contacto_id, { email: args.email }, "email=is.null");
          await repo.actualizarContacto(conv.contacto_id, { consent_at: c.at, consent_version: c.version + " · política " + (c.politica || ""), consent_canal: "chat_lomi_" + conv.canal }, "consent_at=is.null");
          await repo.anotarContacto(conv.contacto_id, "Autorizó y dio sus datos a Lomi: " + datos.nombre + " (" + args.tipo + ")" + (args.nota ? " · " + String(args.nota).slice(0, 400) : ""));
          return { ok: true };
        }
        const anuncio = referral && referral.ad_id ? String(referral.ad_id) : null;
        const primer = (historial.concat(pendientes).find(function(m){ return m.direccion === "entrada" && m.contenido; }) || {}).contenido || textoCliente;
        const contactoId = await repo.guardarContacto({
          nombre: datos.nombre, telefono: conv.canal === "whatsapp" ? conv.id_externo : null, email: args.email || null,
          tipo: args.tipo, negocio: args.negocio || (fichaActual ? fichaActual.tipo_negocio : null),
          propiedad_id: tipoAut === "interesado" && propiedadActual ? String(propiedadActual) : null,
          zonas_interes: args.zonas_interes || null, presupuesto_max: args.presupuesto_max || null, habitaciones_min: args.habitaciones_min || null,
          tipo_inmueble: tipoAut === "propietario" ? (args.tipo_inmueble || null) : null, zona: tipoAut === "propietario" ? (args.zona || null) : null,
          fuente: conv.canal, canal: "chat_lomi", campana: datos.campana || (referral && referral.headline) || null, anuncio: anuncio,
          mensaje: String(primer).slice(0, 1000), notas: args.nota || null, asesor_id: fichaActual ? fichaActual.asesor_id || null : null,
          consent_at: c.at, consent_version: c.version + " · política " + (c.politica || ""), consent_canal: "chat_lomi_" + conv.canal
        });
        if(contactoId) cambios.contacto_id = contactoId;
        return { ok: !!contactoId };
      }

      if(nombre === "pasar_a_humano"){
        cambios.atendido_por = "humano";
        cambios.motivo_humano = String(args.motivo || "otro");
        datos.resumen_humano = String(args.resumen || "").slice(0, 600);
        datos.aviso_pendiente = true; // Fase 2: aviso a Salomón por plantilla de WhatsApp
        if(fichaActual && fichaActual.asesor_id) cambios.asesor_id = fichaActual.asesor_id;
        return { ok: true, nota: "Listo. Despídete en una línea diciendo que el asesor encargado te escribe por aquí tan pronto como sea posible." };
      }

      if(nombre === "registrar_interes_no_inmueble"){
        datos.no_inmueble = args.tipo;
        if(args.tipo !== "ajeno") cambios.estado = "cerrado";
        return { ok: true };
      }
      return { ok: false, motivo: "Herramienta desconocida." };
    }

    // Prompt del sistema: reglas fijas + ficha editable + estado de la conversación.
    const ejemplos = elegirCorrecciones(await repo.correcciones(), textoCliente);
    const temporada = T.tonoDeTemporada ? T.tonoDeTemporada(ahora()) : "";
    let sistema = [
      T.REGLAS,
      temporada ? "\n" + temporada : "",
      "",
      "FICHA DE " + String(config.nombre_agente || "Lomi").toUpperCase() + " (lo que sabes de LoMaz Home)",
      config.ficha || "",
      "",
      "ESTADO DE LA CONVERSACIÓN",
      "- Canal: " + conv.canal + ". Estado: " + (conv.estado || "nuevo") + ".",
      "- Autorización de datos: interesado = " + ((consentimientos.interesado || {}).estado || "sin pedir") + "; propietario = " + ((consentimientos.propietario || {}).estado || "sin pedir") + "." +
        (datos.autorizacion_pendiente ? " Ya se le envió el texto de autorización (" + datos.autorizacion_pendiente + ") y aún no responde: no la vuelvas a pedir en este turno." : "") +
        (!consentimientos.interesado && !consentimientos.propietario && !datos.autorizacion_pendiente && !datos.autorizacion_ofrecida ?
          " Si en este turno ya sabes cuál es el inmueble, después de tu respuesta el código le envía la pregunta de autorización con botones: responde en una o dos líneas y no cierres con otra pregunta." : ""),
      datos.nombre ? "- Nombre del cliente: " + datos.nombre + "." : "- Aún no sabes el nombre del cliente.",
      datos.inmueble_no_disponible ? "- El inmueble que mencionó (LH-" + datos.inmueble_no_disponible + ") ya no está disponible." : "",
      avisoPortal && !fichaActual ? "- Este cliente llegó por un aviso de " + avisoPortal.portal + ": «" + avisoPortal.texto + "». Ese inmueble no está en tu inventario, así que no tienes su ficha. No le preguntes cuál inmueble es: ya lo dijo en el portal. Si responde cuándo puede visitarlo, quiere verlo o pregunta un dato que no tienes, pásalo al equipo con pasar_a_humano (motivo «visita» o «dato_faltante») y dile que el asesor le escribe por aquí." : "",
      referral && !fichaActual ? "- Llegó desde un anuncio no registrado. Título: «" + (referral.headline || "") + "». Texto: «" + String(referral.body || "").slice(0, 300) + "». Usa buscar_inmuebles para ubicarlo y confírmalo con el cliente." : "",
      fichaActual ? "\nINMUEBLE ACTUAL (datos del inventario)\n" + JSON.stringify(fichaParaModelo(fichaActual)) : "",
      ejemplos.length ? "\nRESPUESTAS CORREGIDAS POR EL EQUIPO (imita el tono y el fondo cuando el caso se parezca)\n" + ejemplos.map(function(c){ return "Cliente: " + c.mensaje_cliente + "\nRespuesta correcta: " + c.respuesta_correcta; }).join("\n---\n") : ""
    ].filter(function(l){ return l !== ""; }).join("\n");

    const mensajes = [];
    historial.forEach(function(m){
      const rol = m.direccion === "entrada" ? "user" : "assistant";
      const texto = String(m.contenido || "").replace(/^\[botón:[^\]]*\]\s*/, "").trim();
      if(!texto) return;
      if(mensajes.length && mensajes[mensajes.length - 1].role === rol) mensajes[mensajes.length - 1].content += "\n" + texto;
      else mensajes.push({ role: rol, content: texto });
    });
    // Lo que le enviamos antes de que el cliente escribiera (la plantilla del primer mensaje) no puede ir
    // como primer turno del modelo; antes se borraba y Lomi no sabía qué le había preguntado
    // (p. ej. «Mejor fin de semana» lo tomó como despedida). Ahora va como contexto del sistema.
    const previos = [];
    while(mensajes.length && mensajes[0].role !== "user") previos.push(mensajes.shift().content);
    if(previos.length) sistema += "\n\nANTES DE QUE EL CLIENTE ESCRIBIERA, LOMAZ HOME LE ENVIÓ ESTE MENSAJE (el cliente puede estar respondiéndolo)\n" + previos.join("\n").slice(0, 1500);
    if(mensajes.length && mensajes[mensajes.length - 1].role === "user") mensajes[mensajes.length - 1].content += "\n" + textoCliente;
    else mensajes.push({ role: "user", content: textoCliente });

    let textoFinal = "";
    for(let ronda = 0; ronda < MAX_RONDAS && !finTurno; ronda++){
      const r = await claude({ system: sistema, messages: mensajes, tools: HERRAMIENTAS });
      const bloques = (r && r.content) || [];
      const texto = bloques.filter(function(b){ return b.type === "text"; }).map(function(b){ return b.text; }).join("\n").trim();
      const usos = bloques.filter(function(b){ return b.type === "tool_use"; });
      if(texto) textoFinal = texto;
      if(!usos.length || r.stop_reason !== "tool_use") break;
      mensajes.push({ role: "assistant", content: bloques });
      const resultados = [];
      for(let i = 0; i < usos.length; i++){
        const salida = await ejecutar(usos[i].name, usos[i].input || {});
        resultados.push({ type: "tool_result", tool_use_id: usos[i].id, content: JSON.stringify(salida) });
      }
      mensajes.push({ role: "user", content: resultados });
      textoFinal = finTurno ? texto : "";
    }

    // Verificaciones finales del texto antes de enviarlo.
    let final = formatoChat(textoFinal);
    if(final.indexOf(T.MARCA_PROMPT) >= 0 || /pedir_autorizacion|buscar_inmuebles|detalle_inmueble|INMUEBLE ACTUAL/.test(final)){
      alertas.push("intento_de_revelar_prompt");
      final = mensajesFijos.fuera_de_tema;
    }
    const inventados = montos(final).filter(function(n){ return !montoPermitido(n, permitidos); });
    if(inventados.length){
      alertas.push("precio_no_verificado:" + inventados.join("|"));
      final = mensajesFijos.sin_dato;
    }
    const textosSalida = final ? partirEnMensajes(final).map(function(t){ return { tipo: "texto", texto: t }; }) : [];
    // El texto de Claude va después de los medios y antes del texto legal de autorización.
    const iBotones = salidas.findIndex(function(s){ return s.legal || s.tipo === "botones"; });
    if(iBotones >= 0) salidas.splice.apply(salidas, [iBotones, 0].concat(textosSalida));
    else textosSalida.forEach(function(s){ salidas.push(s); });
    if(!salidas.length) salidas.push({ tipo: "texto", texto: mensajesFijos.sin_dato });

    // Autorización de datos automática: la primera vez que Lomi ya sabe cuál inmueble es y dio
    // información, el código envía el texto legal con los botones (una sola vez por conversación).
    // No depende de que Claude se acuerde. Si el cliente autoriza, en el turno siguiente se le pide el nombre.
    if(propiedadActual && final && !finTurno && !alertas.length && cambios.atendido_por !== "humano" && !datos.no_inmueble &&
       !consentimientos.interesado && !consentimientos.propietario && !datos.autorizacion_pendiente && !datos.autorizacion_ofrecida){
      datos.autorizacion_pendiente = "interesado";
      datos.autorizacion_ofrecida = true;
      salidas.push(mensajeAutorizacion("interesado"));
      herramientas.push("autorizacion_automatica");
    }

    // Estado de la conversación según lo que pasó en este turno.
    if(cambios.atendido_por === "humano") cambios.estado = "humano";
    else if(!cambios.estado){
      if(herramientas.indexOf("autorizacion_automatica") >= 0) cambios.estado = "informando";
      else if(datos.autorizacion_pendiente || herramientas.indexOf("guardar_contacto") >= 0) cambios.estado = "datos";
      else if(herramientas.some(function(h){ return /^enviar_/.test(h); })) cambios.estado = "medios";
      else if(propiedadActual) cambios.estado = "informando";
      else if(herramientas.indexOf("buscar_inmuebles") >= 0) cambios.estado = "identificando";
      else cambios.estado = "filtrando";
    }
    ponerAvisoSiFalta();
    cambios.propiedad_actual_id = propiedadActual || null;
    return { salidas: salidas, herramientas: herramientas, alertas: alertas, cambios: cambios };
  }

  return { atender: atender };
}

module.exports = {
  crearAgente: crearAgente,
  interno: { formatoChat: formatoChat, montos: montos, montosCliente: montosCliente, montoPermitido: montoPermitido, idEnTexto: idEnTexto, precioTexto: precioTexto, fichaParaModelo: fichaParaModelo, elegirCorrecciones: elegirCorrecciones, esAutorespuesta: esAutorespuesta, partirEnMensajes: partirEnMensajes, HERRAMIENTAS: HERRAMIENTAS }
};
