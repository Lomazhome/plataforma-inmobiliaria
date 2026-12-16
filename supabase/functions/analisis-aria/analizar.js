// Análisis semanal de las conversaciones del chat ARIA de lomazhome.com (fase 6 de Lomi 2.0).
// Lee chat_conversaciones (ya guardadas sin nombre, correo ni teléfono) y responde:
//   · cuántas conversaciones hubo, cuántas personas dejaron sus datos y cuántas no autorizaron,
//   · en qué pregunta de ARIA deja de escribir la gente,
//   · qué buscaba cada persona (vender, arrendar su inmueble, comprar, arrendar para vivir…),
//   · qué pregunta la gente por su cuenta y qué mensajes ARIA no entendió,
//   · desde qué página llegan, y qué conviene ajustar.
// Sin dependencias: lo usan la función de Supabase y las pruebas de Node.

export const ZONA = "America/Bogota";
const DIA = 86400000;

export function fechaEn(d, zona = ZONA) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function norm(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

function corto(t, n) {
  const s = String(t || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// Paso de la conversación según el último mensaje de ARIA. El orden importa: la autorización
// menciona nombre, correo y WhatsApp, y el cierre menciona WhatsApp.
const PASOS = [
  ["datos", /^¡?listo\b|asesor te (contactara|escribe)/],
  ["no_autorizo", /no guardo tus datos/],
  ["autorizacion", /autoriz|responde si o no|aceptas que un asesor/],
  ["visita", /diagnostico lo mas|que te queda mejor/],
  ["ocupacion", /desocupado/],
  ["inmueble", /area|m²|m2|habitaciones/],
  ["barrio", /en que barrio queda/],
  ["busca", /que tipo de inmueble|que buscas/],
  ["whatsapp", /whatsapp/],
  ["correo", /correo/],
  ["nombre", /nombre|como te llamas/],
  ["intencion", /quieres comprar, vender o arrendar/],
  ["informacion", /.*/],
];

export const NOMBRE_PASO = {
  intencion: "Al saludo (no dijo qué necesitaba)",
  informacion: "Después de una respuesta sobre inmuebles, zonas o costos",
  nombre: "Cuando ARIA pidió el nombre",
  correo: "Cuando ARIA pidió el correo",
  whatsapp: "Cuando ARIA pidió el WhatsApp",
  busca: "Cuando ARIA preguntó qué busca (tipo, zona, presupuesto)",
  barrio: "Cuando ARIA preguntó el barrio y el tipo de inmueble",
  inmueble: "Cuando ARIA pidió m², habitaciones y precio",
  ocupacion: "Cuando ARIA preguntó si el inmueble está ocupado",
  visita: "Cuando ARIA ofreció la visita del Diagnóstico LO MÁS",
  autorizacion: "En la autorización de datos",
};

export function pasoDe(textoAria) {
  const x = norm(textoAria);
  for (const [k, rx] of PASOS) if (rx.test(x)) return k;
  return "informacion";
}

// ARIA repitió la pregunta porque no entendió la respuesta.
const NO_ENTENDIO = /^cuentame: ¿?quieres comprar, vender o arrendar|para continuar necesito tu nombre real|necesito tu nombre para que|necesito un correo valido|necesito tu whatsapp con 10|necesito un poco mas de informacion|necesito datos del inmueble|necesito al menos un dato|por favor responde si o no|^¿esta desocupado, lo habitas/;
// Solo de este se guardan ejemplos: los otros son respuestas a datos personales.
const NO_ENTENDIO_GENERAL = /^cuentame: ¿?quieres comprar, vender o arrendar/;

export function intencionDe(texto) {
  const x = norm(texto);
  if (!x) return "otro";
  const dueno = /\b(tengo|mi|nuestro|nuestra)\b.*\b(apartamento|apto|casa|local|oficina|lote|bodega|finca|inmueble|propiedad)\b/.test(x);
  if (/vend/.test(x)) return "vender";
  if (/arrend|arriend|alquil/.test(x)) return dueno || /\b(poner|dar) en arriendo\b|quiero arrendar mi/.test(x) ? "arrendar_mio" : "busca_arriendo";
  if (/compr/.test(x)) return "comprar";
  if (/credito|hipotec|notari|escritura|gastos|fna|fondo nacional|subsidio|leasing/.test(x)) return "dudas";
  if (/\bhola\b|buen(os|as)|saludo/.test(x) && x.length < 25) return "saludo";
  return "otro";
}

export const NOMBRE_INTENCION = {
  vender: "Vender su inmueble",
  arrendar_mio: "Arrendar su inmueble",
  comprar: "Comprar",
  busca_arriendo: "Buscar arriendo para vivir o trabajar",
  dudas: "Dudas de crédito, notaría o costos",
  saludo: "Solo saludó",
  otro: "Otra cosa",
};

const TEMAS = [
  ["precio", "Precios y valor de inmuebles", /precio|cuanto (vale|cuesta|valen|cuestan)|valor|avaluo|cuanto pid/],
  ["credito", "Crédito, FNA o subsidio", /credito|hipotec|fna|fondo nacional|subsidio|leasing|cuota|financ/],
  ["costos", "Gastos de notaría, escritura o comisión", /notari|escritura|registro|comision|honorario|cobran|gastos/],
  ["requisitos", "Requisitos para arrendar (fiador, póliza, papeles)", /requisito|fiador|codeudor|poliza|papeles|documentos|estudio/],
  ["visita", "Visitas y horarios", /visita|ver el|conocer|horario|cita|cuando puedo/],
  ["inventario", "Qué inmuebles hay y dónde", /tienen|hay (algo|apartamento|casa|inmueble)|disponible|barrio|zona|sector|cerca/],
];

function esPregunta(t) {
  const x = norm(t);
  return /\?/.test(t) || /^(que|cuanto|cuanta|cuantos|como|donde|cuando|hay|tienen|me pueden|pueden|se puede)\b/.test(x);
}

export function temaDe(t) {
  const x = norm(t);
  for (const [k, , rx] of TEMAS) if (rx.test(x)) return k;
  return "otra";
}
export const NOMBRE_TEMA = Object.fromEntries(TEMAS.map(([k, n]) => [k, n]).concat([["otra", "Otras preguntas"]]));

export function paginaDe(origen) {
  const p = String(origen || "").split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/, "") || "/";
  return p === "/" || p === "/index.html" ? "Portada" : p.replace(/^\//, "");
}

// Una conversación → qué pasó en ella.
export function analizarConversacion(fila) {
  const msgs = Array.isArray(fila && fila.messages) ? fila.messages.filter((m) => m && typeof m.texto === "string") : [];
  const cliente = msgs.filter((m) => m.de === "cliente");
  const aria = msgs.filter((m) => m.de !== "cliente");
  const ultimaAria = aria.length ? aria[aria.length - 1].texto : "";
  const paso = cliente.length ? pasoDe(ultimaAria) : "intencion";
  const resultado = paso === "datos" ? "datos" : paso === "no_autorizo" ? "no_autorizo" : cliente.length ? "se_fue" : "no_escribio";
  const noEntendio = [];
  let reintentos = 0;
  msgs.forEach((m, i) => {
    if (m.de === "cliente" || !NO_ENTENDIO.test(norm(m.texto))) return;
    const antes = msgs[i - 1];
    if (!antes || antes.de !== "cliente") return;
    reintentos++;
    if (NO_ENTENDIO_GENERAL.test(norm(m.texto))) noEntendio.push(corto(antes.texto, 90));
  });
  const preguntas = cliente.filter((m) => esPregunta(m.texto))
    .filter((m) => !/^\[(nombre|correo|telefono|teléfono)\]/.test(m.texto))
    .map((m) => ({ texto: corto(m.texto, 100), tema: temaDe(m.texto) }));
  return {
    pagina: paginaDe(fila && fila.origen),
    intencion: intencionDe(cliente.length ? cliente[0].texto : ""),
    mensajes: cliente.length,
    paso,
    resultado,
    reintentos,
    noEntendio,
    preguntas,
  };
}

function contar(lista, clave) {
  const m = {};
  lista.forEach((x) => { const k = typeof clave === "function" ? clave(x) : x[clave]; m[k] = (m[k] || 0) + 1; });
  return Object.entries(m).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
}

const CONSEJO = {
  nombre: "Muchos se van cuando ARIA pide el nombre. Puede ayudar que ARIA dé algo útil primero (qué hay en la zona o un rango de precio) y pida el nombre después.",
  correo: "Pedir el correo frena a la gente. Se puede volver opcional y quedarse solo con el WhatsApp.",
  whatsapp: "La gente se detiene al dar el WhatsApp. Puede ayudar decir para qué es: «para mandarte las opciones por ahí».",
  busca: "La pregunta de tipo, zona y presupuesto juntos es mucha. Se puede partir en una pregunta a la vez.",
  barrio: "Se van al preguntar el barrio. Se puede ofrecer una lista de zonas para tocar en vez de escribir.",
  inmueble: "Pedir m², habitaciones y precio juntos es mucho. Se puede pedir un dato a la vez, o dejar el precio para la visita.",
  ocupacion: "Se van al preguntar si el inmueble está ocupado. Se puede pasar esa pregunta a la llamada del asesor.",
  visita: "Se van cuando ARIA ofrece la visita. Se puede ofrecer primero el análisis por WhatsApp y la visita después.",
  autorizacion: "Se van en la autorización de datos. El texto es largo; se puede revisar cómo decirlo más corto, sin quitar lo que pide la Ley 1581.",
  intencion: "Hay quienes abren el chat y no escriben o no dicen qué necesitan. Se pueden poner botones de inicio: comprar, vender, arrendar.",
  informacion: "Hay quienes reciben una respuesta sobre inmuebles o costos y se van sin dejar datos. Se puede cerrar esas respuestas ofreciendo que un asesor les escriba.",
};

// filas: chat_conversaciones de la semana. leadsCrm: contactos creados por el chat en la semana.
export function analizarSemana(filas, opciones) {
  const o = opciones || {};
  const convs = (filas || []).map(analizarConversacion).filter((c) => c.mensajes > 0);
  const datos = convs.filter((c) => c.resultado === "datos").length;
  const noAutorizo = convs.filter((c) => c.resultado === "no_autorizo").length;
  const seFueron = convs.filter((c) => c.resultado === "se_fue");
  const abandono = contar(seFueron, "paso").map(({ k, n }) => ({ paso: k, nombre: NOMBRE_PASO[k] || k, n }));
  const intenciones = contar(convs, "intencion").map(({ k, n }) => {
    const grupo = convs.filter((c) => c.intencion === k);
    return { intencion: k, nombre: NOMBRE_INTENCION[k] || k, n, datos: grupo.filter((c) => c.resultado === "datos").length };
  });
  const paginas = contar(convs, "pagina").map(({ k, n }) => ({ pagina: k, n, datos: convs.filter((c) => c.pagina === k && c.resultado === "datos").length }));
  const preguntas = convs.flatMap((c) => c.preguntas);
  const temas = contar(preguntas, "tema").map(({ k, n }) => ({ tema: k, nombre: NOMBRE_TEMA[k] || k, n, ejemplos: preguntas.filter((p) => p.tema === k).slice(0, 3).map((p) => p.texto) }));
  const noEntendio = convs.flatMap((c) => c.noEntendio);
  const reintentos = convs.reduce((s, c) => s + c.reintentos, 0);

  const consejos = [];
  if (abandono.length && abandono[0].n >= 2 && CONSEJO[abandono[0].paso]) consejos.push(CONSEJO[abandono[0].paso]);
  if (noEntendio.length >= 2) consejos.push("ARIA no entendió " + noEntendio.length + " mensajes. Con los ejemplos de abajo le puedo enseñar a responderlos.");
  const temaFuerte = temas.find((t) => t.tema !== "otra" && t.n >= 2);
  if (temaFuerte) consejos.push("La pregunta que más se repite es sobre " + temaFuerte.nombre.toLowerCase() + ". Le puedo dar a ARIA una respuesta mejor para eso.");
  if (convs.length >= 5 && datos / convs.length < 0.2) consejos.push("Menos de 1 de cada 5 conversaciones termina en datos. Vale la pena mirar primero el paso donde más se van.");

  return {
    desde: o.desde || "",
    hasta: o.hasta || "",
    conversaciones: convs.length,
    sinEscribir: (filas || []).length - convs.length,
    datos,
    noAutorizo,
    seFueron: seFueron.length,
    leadsCrm: typeof o.leadsCrm === "number" ? o.leadsCrm : null,
    abandono,
    intenciones,
    paginas,
    temas,
    noEntendio: noEntendio.slice(0, 6),
    reintentos,
    consejos: consejos.slice(0, 3),
  };
}

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function diaCorto(ymd) {
  const [, m, d] = String(ymd).split("-").map(Number);
  return d + " de " + MESES[m - 1];
}

export function asunto(a) {
  if (!a.conversaciones) return "ARIA esta semana: sin conversaciones";
  return "ARIA esta semana: " + a.conversaciones + (a.conversaciones === 1 ? " conversación" : " conversaciones") + ", " + a.datos + " con datos";
}

function pct(n, d) { return d ? Math.round((n * 100) / d) + " %" : "0 %"; }

export function htmlSemana(a, opciones) {
  const saludo = (opciones && opciones.saludo) || "Salomón";
  const titulo = (t) => '<p style="margin:24px 0 8px;font-weight:bold;font-size:15px;color:#0D1B2E;">' + esc(t) + "</p>";
  const filas = (lista) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + lista.map(([izq, der]) =>
    '<tr><td style="padding:7px 0;border-bottom:1px solid #E6EAF2;font-size:14px;line-height:1.45;">' + izq + '</td><td style="padding:7px 0 7px 10px;border-bottom:1px solid #E6EAF2;font-size:14px;text-align:right;white-space:nowrap;">' + der + "</td></tr>").join("") + "</table>";
  const vinieta = (lista) => lista.map((t) => '<p style="margin:0 0 6px;font-size:14px;line-height:1.5;">· ' + esc(t) + "</p>").join("");
  let cuerpo;
  if (!a.conversaciones) {
    cuerpo = "<p>Esta semana nadie le escribió a ARIA en la página.</p>";
  } else {
    cuerpo =
      "<p style=\"margin:0 0 10px;\">ARIA tuvo <b>" + a.conversaciones + "</b> " + (a.conversaciones === 1 ? "conversación" : "conversaciones") + ". <b>" + a.datos + "</b> " + (a.datos === 1 ? "persona dejó" : "personas dejaron") + " sus datos (" + pct(a.datos, a.conversaciones) + ")" +
      (a.noAutorizo ? ", " + a.noAutorizo + " no " + (a.noAutorizo === 1 ? "autorizó" : "autorizaron") + " guardarlos" : "") +
      " y " + a.seFueron + " se " + (a.seFueron === 1 ? "fue" : "fueron") + " antes de terminar.</p>" +
      (a.leadsCrm !== null ? '<p style="margin:0 0 10px;font-size:14px;color:#5A6A86;">En Contactos entraron ' + a.leadsCrm + " desde el chat esta semana.</p>" : "") +
      (a.consejos.length ? titulo("Qué ajustar") + vinieta(a.consejos) : "") +
      (a.abandono.length ? titulo("Dónde deja de escribir la gente") + filas(a.abandono.map((x) => [esc(x.nombre), String(x.n)])) : "") +
      titulo("Qué buscaban") + filas(a.intenciones.map((x) => [esc(x.nombre), x.n + " · " + x.datos + " con datos"])) +
      (a.temas.length ? titulo("Qué preguntaron por su cuenta") + a.temas.map((t) => '<p style="margin:0 0 4px;font-size:14px;"><b>' + esc(t.nombre) + "</b> · " + t.n + "</p>" + t.ejemplos.map((e) => '<p style="margin:0 0 4px 12px;font-size:13px;color:#5A6A86;">«' + esc(e) + "»</p>").join("")).join("") : "") +
      (a.noEntendio.length ? titulo("Mensajes que ARIA no entendió") + a.noEntendio.map((e) => '<p style="margin:0 0 4px;font-size:13px;color:#5A6A86;">«' + esc(e) + "»</p>").join("") : "") +
      titulo("Desde qué página escribieron") + filas(a.paginas.map((x) => [esc(x.pagina), x.n + " · " + x.datos + " con datos"]));
  }
  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:#F4F6FA;font-family:Arial,Helvetica,sans-serif;color:#12233F;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;padding:28px 14px;"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:14px;overflow:hidden;">' +
    '<tr><td style="background:#0D1B2E;padding:20px 28px;font-family:Georgia,serif;font-size:22px;color:#FFFFFF;">Lo<i style="color:#C9A96E;">Maz</i> Home</td></tr>' +
    '<tr><td style="padding:26px 28px 24px;font-size:15px;line-height:1.6;">' +
    '<p style="margin:0 0 6px;color:#5A6A86;font-size:13px;">Chat ARIA · del ' + esc(diaCorto(a.desde)) + " al " + esc(diaCorto(a.hasta)) + "</p>" +
    '<p style="margin:0 0 12px;">Buenos días, ' + esc(saludo) + ".</p>" + cuerpo +
    '<p style="margin:22px 0 0;font-size:12px;color:#8A96AB;">Las conversaciones se guardan sin nombre, correo ni teléfono.</p>' +
    "</td></tr></table></td></tr></table></body></html>";
}
