// Mensaje del asesor para seguir el hilo de Lomi (botón verde «WhatsApp» de la ficha en Contactos).
//
// Salomón lo pidió el 22 dic 2026: cuando Lomi ya filtró y le pasa el lead a un asesor, el botón
// de WhatsApp de la ficha abre el chat del cliente con un mensaje listo que (1) presenta al asesor
// con su nombre, como «Salomón Mazabell», y (2) sigue lo que el cliente venía hablando con Lomi
// (por ejemplo, la visita que pidió). Así para cada asesor que trabaje con LoMaz.
//
// El asesor lo ve en su WhatsApp y lo puede cambiar antes de enviarlo: aquí no se envía nada.
// Lo usa api/mensajeria-simulador.js con { modo: "mensaje_asesor", contacto_id }.

const T = require("./textos-lomi.js");

// En Navidad (hasta el 24 dic) y año nuevo (25 dic al 6 ene) el mensaje lleva un deseo breve (Salomón, 23 dic 2026).
function sistemaConTemporada(ahora){
  const t = new Date(ahora || Date.now()).getTime();
  if(!(t < Date.parse(T.TEMPORADA_HASTA))) return SISTEMA;
  return SISTEMA + "\n\nTEMPORADA: estamos en " + (T.enNavidad(t) ? "Navidad" : "año nuevo (la Navidad ya pasó)") + ". Escribe con calidez fraternal y agrega un deseo breve como «" + T.deseoDeTemporada(t) + "», sin alargar el mensaje.";
}

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 300); }

// «Salomón Mazabell Torres Barrera» → «Salomón Mazabell».
function nombreCorto(n){ return limpio(n, 80).split(" ").slice(0, 2).join(" "); }
function primerNombre(n){
  const p = limpio(n, 60).split(" ")[0] || "";
  if(!p || /\d|@/.test(p)) return "";
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

function datosDeFicha(p){
  if(!p) return "Sin inmueble identificado.";
  // La descripción y las características que escribió el equipo son la fuente: los campos sueltos en
  // 0 o «no» suelen ser valores por defecto (por ejemplo, administración 0 o mascotas «no» en Lyon I,
  // cuya descripción dice que el canon incluye la administración y que se aceptan mascotas).
  const admin = Number(p.precio_admin || p.administracion || 0);
  const d = { titulo: p.titulo, barrio: p.barrio, negocio: p.tipo_negocio, precio: p.precio, habitaciones: p.habitaciones, banos: p.banos, area: p.area_construida || p.area_privada || null, piso: p.piso,
    descripcion: limpio(p.descripcion, 1500) || null, caracteristicas: Array.isArray(p.caracteristicas) ? p.caracteristicas.slice(0, 30) : null };
  if(admin > 0) d.administracion_mensual = admin;
  return JSON.stringify(d);
}

const SISTEMA = [
  "Escribes el WhatsApp que un asesor de LoMaz Home (inmobiliaria en Bogotá) le manda a un cliente que ya habló con Lomi, el asistente digital de LoMaz, y que Lomi le pasó a ese asesor.",
  "Reglas:",
  "- Escribe en español de Colombia, de tú, cordial y muy corto: 2 a 4 frases, sin listas, sin emojis, sin firma al final.",
  "- Empieza saludando al cliente por su primer nombre y presentando al asesor así: «soy {nombre del asesor}, asesor de LoMaz Home».",
  "- Sigue el hilo: di en pocas palabras que Lomi te pasó su solicitud y retoma lo que el cliente pidió (por ejemplo, la visita del día que dijo).",
  "- Si el cliente pidió visitar un día sin hora, pregúntale qué hora le queda mejor ese día, en la mañana o en la tarde. No propongas tú horas concretas.",
  "- Si el cliente hizo preguntas que Lomi no respondió o dejó dudosas (administración, mascotas, parqueadero, etc.), respóndelas de una vez si la descripción o las características de la ficha lo dicen claramente (por ejemplo, «el canon incluye la administración», «se aceptan mascotas»). Si la ficha no lo dice, di que se lo confirmas. Nunca lo deduzcas de un campo en 0.",
  "- No inventes precios, fechas, horas, direcciones ni datos del inmueble. Nunca des torre ni número de apartamento.",
  "- Devuelve solo el texto del mensaje, sin comillas."
].join("\n");

// dep: { repo, claude }
function crearMensajeAsesor(dep){
  const repo = dep.repo;

  return async function redactar(usuarioId, contactoId){
    const asesor = await repo.asesor(usuarioId);
    if(!asesor) return { ok: false, http: 403, mensaje: "Tu usuario no está activo en la plataforma." };
    const c = await repo.contactoPorId(contactoId);
    if(!c) return { ok: false, http: 404, mensaje: "No encontré ese contacto." };
    const yo = nombreCorto(asesor.nombre_completo) || "tu asesor";
    const cliente = primerNombre(c.nombre);
    const saludo = "Hola" + (cliente ? " " + cliente : "") + ", soy " + yo + ", asesor de LoMaz Home.";

    const conv = await repo.conversacionDeContacto(c.id);
    const msgs = conv ? await repo.historial(conv.id, 30) : [];
    const ficha = await repo.inmueble((conv && conv.propiedad_actual_id) || c.propiedad_id).catch(function(){ return null; });
    let motivo = "";
    const respaldo = saludo + (ficha && ficha.barrio ? " Te escribo por el inmueble en " + limpio(ficha.barrio, 60) + "." : " Te escribo por tu solicitud.") + " ¿Cuándo te queda bien que hablemos o que lo visites?";
    if(!msgs.length || !dep.claude) return { ok: true, texto: respaldo, hilo: false, motivo: !conv ? "sin_conversacion" : (!msgs.length ? "sin_mensajes" : "sin_claude") };

    const charla = msgs.map(function(m){
      const quien = m.direccion === "entrada" ? "Cliente" : "Lomi";
      return quien + ": " + limpio(String(m.contenido || "").replace(/^\[botón:[^\]]*\]\s*/, ""), 400);
    }).join("\n");
    const resumen = conv && conv.datos && conv.datos.resumen_humano ? limpio(conv.datos.resumen_humano, 500) : "";
    const pedido = "Nombre del asesor: " + yo + "\nNombre del cliente: " + (limpio(c.nombre, 80) || "sin nombre") +
      "\nResumen que dejó Lomi: " + (resumen || "sin resumen") + "\nFicha del inmueble: " + datosDeFicha(ficha) +
      "\n\nConversación con Lomi (de la más antigua a la más reciente):\n" + charla;
    try{
      const r = await dep.claude({ system: sistemaConTemporada(dep.ahora ? dep.ahora() : Date.now()), messages: [{ role: "user", content: pedido }], max_tokens: 2000 });
      const texto = limpio(((r && r.content) || []).filter(function(b){ return b.type === "text"; }).map(function(b){ return b.text; }).join(" "), 900)
        .replace(/^["«]|["»]$/g, "");
      if(texto.length < 20) return { ok: true, texto: respaldo, hilo: false, motivo: "texto_corto:" + String(r && r.stop_reason) + ":" + ((r && r.content) || []).map(function(b){ return b.type; }).join(",") };
      return { ok: true, texto: texto, hilo: true };
    }catch(e){
      motivo = String(e && e.message || "error").slice(0, 160);
      console.error("mensaje-asesor:", motivo);
      return { ok: true, texto: respaldo, hilo: false, motivo: motivo };
    }
  };
}

module.exports = { crearMensajeAsesor, nombreCorto };
