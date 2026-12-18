// Análisis semanal del manejo de los leads en Contactos (app LoMaz CRM).
// Cada lunes responde, para la semana anterior (lunes a domingo, hora de Bogotá):
//   · cuántos leads llegaron y por qué fuente (Metrocuadrado, Finca Raíz, página, redes…),
//   · cuánto tardó el equipo en escribirles por primera vez, en total y por asesor,
//   · qué leads activos quedaron sin seguimiento,
//   · qué fuente llega a cita y a negocio, y qué se perdió o se descartó y por qué,
//   · cómo va contra la semana anterior y qué conviene mejorar.
// Solo cuenta leads que entraron desde que arrancó el CRM (INICIO_CRM): los anteriores se
// manejaron a mano y no tienen historial.
// Sin dependencias: lo usan la función de Supabase y las pruebas de Node.

export const ZONA = "America/Bogota";
export const INICIO_CRM = "2026-12-17T05:00:00Z";
export const DIAS_SIN_SEGUIMIENTO = 3;
const DIA = 86400000;
const HORA = 3600000;
const OFFSET_BOGOTA = 5 * HORA; // Bogotá no cambia de hora (UTC-5 todo el año).
export const HORA_ABRE = 7;
export const HORA_CIERRA = 20;

export function fechaEn(d, zona = ZONA) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const ETAPAS = ["nuevo", "contactado", "cita", "propuesta", "activo", "oferta", "cerrado"];
const IDX = Object.fromEntries(ETAPAS.map((e, i) => [e, i]));
const LLEGO_A_CITA = IDX.cita;

export function descartado(c) {
  return c.etapa === "perdido" && /^Descartado/i.test(c.motivo_perdida || "");
}

// Desde cuándo corre el reloj de respuesta: si el lead llega de noche (antes de las 7 a. m. o
// después de las 8 p. m.), el reloj arranca a las 7 a. m. siguientes.
export function inicioReloj(ms) {
  const local = new Date(ms - OFFSET_BOGOTA);
  const h = local.getUTCHours();
  const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + OFFSET_BOGOTA;
  if (h < HORA_ABRE) return base + HORA_ABRE * HORA;
  if (h >= HORA_CIERRA) return base + DIA + HORA_ABRE * HORA;
  return ms;
}

export function textoMinutos(min) {
  if (min === null || min === undefined) return "—";
  if (min < 60) return Math.max(1, Math.round(min)) + " min";
  const h = min / 60;
  if (h < 24) return (Math.round(h * 10) / 10).toString().replace(".", ",") + " h";
  const d = Math.round(h / 24 * 10) / 10;
  return d.toString().replace(".", ",") + (d === 1 ? " día" : " días");
}

export function mediana(nums) {
  const a = nums.filter((n) => typeof n === "number" && isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const NOMBRE_FUENTE = {
  metrocuadrado: "Metrocuadrado",
  fincaraiz: "Finca Raíz",
  chat_aria: "Chat de la página",
  formulario: "Formulario de la página",
  web: "Página web",
  pagina: "Página web",
  facebook: "Facebook",
  marketplace: "Facebook Marketplace",
  instagram: "Instagram",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
  referido: "Referido",
  manual: "Registrado a mano",
};

export function fuenteDe(c) {
  const k = String(c.canal || c.fuente || "otro").toLowerCase().trim() || "otro";
  return NOMBRE_FUENTE[k] || (k.charAt(0).toUpperCase() + k.slice(1));
}

function primerNombre(n) {
  return String(n || "").trim().split(/\s+/)[0] || "Sin nombre";
}

// datos: { desde, hasta (YYYY-MM-DD), inicioMs, finMs, ahoraMs, contactos, actividades, seguimientos,
//          citas, nombres: {id: nombre}, anterior: (resultado de la semana anterior o null) }
// contactos: todos los creados desde INICIO_CRM. actividades: las de esos contactos.
export function analizarSemana(datos) {
  const d = datos || {};
  const inicioMs = d.inicioMs, finMs = d.finMs, ahora = d.ahoraMs || finMs;
  const nombres = d.nombres || {};
  const nombre = (id) => (id ? nombres[id] || "Otro usuario" : "Sin asignar");
  const inicioCrm = Date.parse(INICIO_CRM);
  const contactos = (d.contactos || []).filter((c) => c && c.id && Date.parse(c.created_at) >= inicioCrm);

  // Actividades hechas por una persona del equipo (las del sistema no cuentan como respuesta).
  const porContacto = new Map();
  (d.actividades || []).forEach((a) => {
    if (!a || !a.usuario_id || !a.contacto_id) return;
    const l = porContacto.get(a.contacto_id) || [];
    l.push({ t: Date.parse(a.created_at), usuario: a.usuario_id, tipo: a.tipo });
    porContacto.set(a.contacto_id, l);
  });
  porContacto.forEach((l) => l.sort((x, y) => x.t - y.t));

  // 1. Leads nuevos de la semana y su primera respuesta.
  const nuevos = contactos.filter((c) => { const t = Date.parse(c.created_at); return t >= inicioMs && t < finMs; });
  const respuestas = nuevos.map((c) => {
    const creado = Date.parse(c.created_at);
    const acts = (porContacto.get(c.id) || []).filter((a) => a.t >= creado);
    const primera = acts.find((a) => a.tipo === "whatsapp" || a.tipo === "llamada" || a.tipo === "nota" || a.tipo === "etapa") || null;
    const minutos = primera ? Math.max(0, (primera.t - Math.min(inicioReloj(creado), primera.t)) / 60000) : null;
    return { c, primera, minutos, descartado: descartado(c) };
  });
  const validos = respuestas.filter((r) => !r.descartado);
  const respondidos = validos.filter((r) => r.primera);
  const sinRespuesta = validos.filter((r) => !r.primera);
  const enUnaHora = respondidos.filter((r) => r.minutos <= 60).length;

  // 2. Por fuente.
  const fuentes = new Map();
  respuestas.forEach((r) => {
    const k = fuenteDe(r.c);
    const f = fuentes.get(k) || { fuente: k, leads: 0, respondidos: 0, cita: 0, cerrados: 0, descartados: 0 };
    f.leads++;
    if (r.descartado) f.descartados++;
    else {
      if (r.primera) f.respondidos++;
      if ((IDX[r.c.etapa] ?? -1) >= LLEGO_A_CITA) f.cita++;
      if (r.c.etapa === "cerrado") f.cerrados++;
    }
    fuentes.set(k, f);
  });
  const porFuente = Array.from(fuentes.values()).sort((a, b) => b.leads - a.leads || a.fuente.localeCompare(b.fuente));

  // 3. Por asesor: leads nuevos que le tocaron, cuánto tardó, citas, pendientes.
  const asesores = new Map();
  const deAsesor = (id) => {
    const k = id || "";
    if (!asesores.has(k)) asesores.set(k, { id: id || null, nombre: nombre(id), leads: 0, respondidos: 0, tiempos: [], citas: 0, sinSeguimiento: 0, atrasados: 0 });
    return asesores.get(k);
  };
  validos.forEach((r) => {
    const quien = r.primera ? r.primera.usuario : r.c.asesor_id;
    const a = deAsesor(quien);
    a.leads++;
    if (r.primera) { a.respondidos++; a.tiempos.push(r.minutos); }
  });
  (d.citas || []).forEach((ci) => {
    const t = Date.parse(ci.fecha_hora);
    if (t >= inicioMs && t < finMs && !/cancel/i.test(ci.estado || "")) deAsesor(ci.asesor_id).citas++;
  });

  // 4. Leads activos sin seguimiento: nadie del equipo les ha hecho nada en DIAS_SIN_SEGUIMIENTO
  //    días y no tienen una próxima acción ni un mensaje programado para hoy o después.
  const hoy = fechaEn(new Date(ahora));
  const segPend = new Map();
  (d.seguimientos || []).forEach((s) => {
    if (!s || s.hecho || s.omitido || !s.fecha) return;
    const l = segPend.get(s.contacto_id) || [];
    l.push(String(s.fecha).slice(0, 10));
    segPend.set(s.contacto_id, l);
  });
  const activos = contactos.filter((c) => c.etapa !== "cerrado" && c.etapa !== "perdido");
  const sinSeguimiento = [];
  let mensajesAtrasados = 0;
  activos.forEach((c) => {
    const pend = segPend.get(c.id) || [];
    const atrasados = pend.filter((f) => f < hoy).length;
    mensajesAtrasados += atrasados;
    if (atrasados) deAsesor(c.asesor_id).atrasados += atrasados;
    const acts = porContacto.get(c.id) || [];
    const ultima = acts.length ? acts[acts.length - 1].t : null;
    const tieneProxima = (c.proxima_fecha && String(c.proxima_fecha).slice(0, 10) >= hoy) || pend.some((f) => f >= hoy);
    const quietoDesde = ultima || Date.parse(c.created_at);
    const dias = Math.floor((ahora - quietoDesde) / DIA);
    if (!tieneProxima && dias >= DIAS_SIN_SEGUIMIENTO) {
      sinSeguimiento.push({ contacto_id: c.id, nombre: primerNombre(c.nombre), asesor: nombre(c.asesor_id), dias, nunca: !ultima, fuente: fuenteDe(c) });
      deAsesor(c.asesor_id).sinSeguimiento++;
    }
  });
  sinSeguimiento.sort((a, b) => b.dias - a.dias);

  // 5. Perdidos y descartados en la semana, por motivo.
  const motivos = new Map();
  contactos.forEach((c) => {
    if (c.etapa !== "perdido") return;
    const t = Date.parse(c.updated_at || c.created_at);
    if (!(t >= inicioMs && t < finMs)) return;
    const m = String(c.motivo_perdida || "Sin motivo").split("·")[0].trim() || "Sin motivo";
    motivos.set(m, (motivos.get(m) || 0) + 1);
  });
  const perdidos = Array.from(motivos.entries()).map(([motivo, n]) => ({ motivo, n })).sort((a, b) => b.n - a.n);

  const cerradosSemana = contactos.filter((c) => c.etapa === "cerrado" && c.cerrado_at && Date.parse(c.cerrado_at) >= inicioMs && Date.parse(c.cerrado_at) < finMs).length;
  const citasSemana = Array.from(asesores.values()).reduce((s, a) => s + a.citas, 0);

  const porAsesor = Array.from(asesores.values())
    .map((a) => ({ id: a.id, nombre: a.nombre, leads: a.leads, respondidos: a.respondidos, mediana_min: mediana(a.tiempos), citas: a.citas, sin_seguimiento: a.sinSeguimiento, atrasados: a.atrasados }))
    .filter((a) => a.leads || a.citas || a.sin_seguimiento || a.atrasados)
    .sort((a, b) => b.leads - a.leads || a.nombre.localeCompare(b.nombre));

  const r = {
    desde: d.desde || "",
    hasta: d.hasta || "",
    leads: nuevos.length,
    descartados: respuestas.filter((x) => x.descartado).length,
    respondidos: respondidos.length,
    sin_respuesta: sinRespuesta.length,
    en_una_hora: enUnaHora,
    mediana_min: mediana(respondidos.map((x) => x.minutos)),
    citas: citasSemana,
    cerrados: cerradosSemana,
    activos: activos.length,
    sin_seguimiento: sinSeguimiento.length,
    mensajes_atrasados: mensajesAtrasados,
    por_fuente: porFuente,
    por_asesor: porAsesor,
    perdidos,
    lista_sin_seguimiento: sinSeguimiento.slice(0, 10),
    anterior: d.anterior ? resumenCorto(d.anterior) : null,
  };
  r.consejos = consejosBase(r);
  return r;
}

// Lo que se guarda de cada semana para comparar la siguiente (sin nombres de clientes).
export function resumenCorto(r) {
  if (!r) return null;
  return {
    desde: r.desde, hasta: r.hasta, leads: r.leads, respondidos: r.respondidos, sin_respuesta: r.sin_respuesta,
    en_una_hora: r.en_una_hora, mediana_min: r.mediana_min, citas: r.citas, cerrados: r.cerrados,
    sin_seguimiento: r.sin_seguimiento, mensajes_atrasados: r.mensajes_atrasados,
  };
}

// Lo que se le pasa a la IA para escribir los consejos: solo números y nombres del equipo.
export function paraIA(r) {
  return {
    semana: r.desde + " a " + r.hasta,
    leads_nuevos: r.leads, descartados: r.descartados, respondidos: r.respondidos, sin_respuesta: r.sin_respuesta,
    respondidos_en_1_hora: r.en_una_hora, mediana_primera_respuesta: textoMinutos(r.mediana_min),
    citas: r.citas, negocios_cerrados: r.cerrados, leads_activos: r.activos,
    activos_sin_seguimiento: r.sin_seguimiento, mensajes_de_seguimiento_atrasados: r.mensajes_atrasados,
    por_fuente: r.por_fuente,
    por_asesor: r.por_asesor.map((a) => ({ asesor: a.nombre, leads: a.leads, respondidos: a.respondidos, mediana_respuesta: textoMinutos(a.mediana_min), citas: a.citas, sin_seguimiento: a.sin_seguimiento, mensajes_atrasados: a.atrasados })),
    perdidos_por_motivo: r.perdidos,
    semana_anterior: r.anterior,
  };
}

// Consejos por reglas: se usan siempre que la IA no responda.
export function consejosBase(r) {
  const c = [];
  if (r.sin_respuesta) c.push((r.sin_respuesta === 1 ? "Un lead quedó" : r.sin_respuesta + " leads quedaron") + " sin primer mensaje. Lo ideal es escribir a todos el mismo día.");
  if (r.respondidos >= 3 && r.mediana_min !== null && r.mediana_min > 60) c.push("La primera respuesta tarda " + textoMinutos(r.mediana_min) + " en la mitad de los casos. Responder en menos de una hora sube mucho las citas.");
  if (r.sin_seguimiento) c.push((r.sin_seguimiento === 1 ? "Un lead activo lleva" : r.sin_seguimiento + " leads activos llevan") + " " + DIAS_SIN_SEGUIMIENTO + " días o más sin que nadie le escriba ni tenga próxima acción. Están abajo con su asesor.");
  if (r.mensajes_atrasados) c.push("Hay " + r.mensajes_atrasados + (r.mensajes_atrasados === 1 ? " mensaje de seguimiento atrasado" : " mensajes de seguimiento atrasados") + " en la pestaña «Hoy».");
  const sinCita = r.por_fuente.find((f) => f.leads - f.descartados >= 5 && f.cita === 0);
  if (sinCita) c.push(sinCita.fuente + " trajo " + (sinCita.leads - sinCita.descartados) + " leads y ninguno llegó a cita. Vale la pena revisar qué les estamos respondiendo.");
  return c.slice(0, 4);
}

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x]));
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function diaCorto(ymd) {
  const [, m, dd] = String(ymd).split("-").map(Number);
  return dd + " de " + MESES[m - 1];
}

export function asunto(r) {
  if (!r.leads) return "Leads de la semana: no llegaron leads nuevos";
  return "Leads de la semana: " + r.leads + (r.leads === 1 ? " nuevo" : " nuevos") + ", " + r.sin_seguimiento + " sin seguimiento";
}

function cambio(actual, antes, menorEsMejor) {
  if (antes === null || antes === undefined || actual === null || actual === undefined) return "";
  if (actual === antes) return ' <span style="color:#8A96AB;">(igual que la semana pasada)</span>';
  const mejor = menorEsMejor ? actual < antes : actual > antes;
  return ' <span style="color:' + (mejor ? "#1E8E5A" : "#C0392B") + ';">(' + (menorEsMejor ? (mejor ? "mejor" : "peor") : (actual > antes ? "más" : "menos")) + " que la semana pasada: " + antes + ")</span>";
}

export function htmlSemana(r, opciones) {
  const o = opciones || {};
  const saludo = o.saludo || "Salomón";
  const base = o.base || "https://www.lomazhome.com";
  const consejos = (o.consejos && o.consejos.length ? o.consejos : r.consejos) || [];
  const loBueno = o.loBueno || "";
  const ant = r.anterior;
  const titulo = (t) => '<p style="margin:24px 0 8px;font-weight:bold;font-size:15px;color:#0D1B2E;">' + esc(t) + "</p>";
  const tabla = (cab, filas) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">' +
    '<tr>' + cab.map((h, i) => '<td style="padding:6px 4px;border-bottom:2px solid #E6EAF2;color:#5A6A86;' + (i ? "text-align:right;" : "") + '">' + esc(h) + "</td>").join("") + "</tr>" +
    filas.map((f) => "<tr>" + f.map((v, i) => '<td style="padding:7px 4px;border-bottom:1px solid #E6EAF2;' + (i ? "text-align:right;white-space:nowrap;" : "") + '">' + v + "</td>").join("") + "</tr>").join("") + "</table>";
  const vinieta = (lista) => lista.map((t) => '<p style="margin:0 0 6px;font-size:14px;line-height:1.5;">· ' + esc(t) + "</p>").join("");

  let cuerpo = "";
  if (!r.leads && !r.activos) {
    cuerpo = "<p>Esta semana no llegaron leads nuevos y no hay leads activos en Contactos.</p>";
  } else {
    cuerpo =
      '<p style="margin:0 0 8px;">Llegaron <b>' + r.leads + "</b> " + (r.leads === 1 ? "lead nuevo" : "leads nuevos") + cambio(r.leads, ant && ant.leads, false) +
      (r.descartados ? " y se " + (r.descartados === 1 ? "eliminó 1" : "eliminaron " + r.descartados) + " (otras inmobiliarias o sin interés)" : "") + ".</p>" +
      '<p style="margin:0 0 8px;">El equipo le escribió a <b>' + r.respondidos + "</b>" + (r.sin_respuesta ? " y <b>" + r.sin_respuesta + "</b> " + (r.sin_respuesta === 1 ? "quedó" : "quedaron") + " sin primer mensaje" : "") + ". " +
      (r.respondidos ? "La primera respuesta tardó <b>" + esc(textoMinutos(r.mediana_min)) + "</b> en la mitad de los casos" + cambio(r.mediana_min === null ? null : Math.round(r.mediana_min), ant && ant.mediana_min !== null && ant.mediana_min !== undefined ? Math.round(ant.mediana_min) : null, true) + ", y " + r.en_una_hora + " de " + r.respondidos + " recibieron respuesta en menos de una hora." : "") + "</p>" +
      '<p style="margin:0 0 8px;">Hubo <b>' + r.citas + "</b> " + (r.citas === 1 ? "cita" : "citas") + cambio(r.citas, ant && ant.citas, false) + (r.cerrados ? " y se " + (r.cerrados === 1 ? "cerró 1 negocio" : "cerraron " + r.cerrados + " negocios") : "") + ". " +
      "Hay <b>" + r.activos + "</b> leads activos y <b>" + r.sin_seguimiento + "</b> sin seguimiento" + cambio(r.sin_seguimiento, ant && ant.sin_seguimiento, true) + ".</p>" +
      '<p style="margin:0 0 8px;font-size:12px;color:#8A96AB;">El tiempo de respuesta cuenta desde las 7 a. m. cuando el lead llega de noche.</p>' +
      (loBueno ? titulo("Lo que va bien") + vinieta([loBueno]) : "") +
      (consejos.length ? titulo("Qué mejorar esta semana") + vinieta(consejos) : "") +
      (r.por_asesor.length ? titulo("Por asesor") + tabla(["Asesor", "Leads", "Respondidos", "Tarda", "Citas", "Sin seguim."],
        r.por_asesor.map((a) => [esc(a.nombre), String(a.leads), String(a.respondidos), esc(textoMinutos(a.mediana_min)), String(a.citas), String(a.sin_seguimiento + (a.atrasados ? " · " + a.atrasados + " msj atrasados" : ""))])) : "") +
      (r.por_fuente.length ? titulo("Por fuente") + tabla(["Fuente", "Leads", "Respondidos", "Llegaron a cita", "Negocios"],
        r.por_fuente.map((f) => [esc(f.fuente) + (f.descartados ? ' <span style="color:#8A96AB;">(' + f.descartados + " eliminados)</span>" : ""), String(f.leads), String(f.respondidos), String(f.cita), String(f.cerrados)])) : "") +
      (r.lista_sin_seguimiento.length ? titulo("Leads sin seguimiento") + r.lista_sin_seguimiento.map((s) =>
        '<p style="margin:0 0 6px;font-size:14px;"><a href="' + base + "/contactos.html?id=" + encodeURIComponent(s.contacto_id) + '" style="color:#12233F;font-weight:bold;">' + esc(s.nombre) + "</a> · " + esc(s.fuente) + " · " + esc(s.asesor) + " · " +
        (s.nunca ? "nadie le ha escrito (" + s.dias + (s.dias === 1 ? " día" : " días") + ")" : s.dias + " días sin seguimiento") + "</p>").join("") +
        (r.sin_seguimiento > r.lista_sin_seguimiento.length ? '<p style="margin:0;font-size:13px;color:#5A6A86;">Y ' + (r.sin_seguimiento - r.lista_sin_seguimiento.length) + " más en Contactos.</p>" : "") : "") +
      (r.perdidos.length ? titulo("Perdidos o eliminados esta semana") + vinieta(r.perdidos.map((p) => p.motivo + ": " + p.n)) : "") +
      '<p style="margin:24px 0 8px;"><a href="' + base + '/contactos.html" style="display:inline-block;background:#0D1B2E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:10px;">Abrir Contactos</a></p>';
  }
  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:#F4F6FA;font-family:Arial,Helvetica,sans-serif;color:#12233F;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;padding:28px 14px;"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:14px;overflow:hidden;">' +
    '<tr><td style="background:#0D1B2E;padding:20px 28px;font-family:Georgia,serif;font-size:22px;color:#FFFFFF;">Lo<i style="color:#C9A96E;">Maz</i> Home</td></tr>' +
    '<tr><td style="padding:26px 28px 24px;font-size:15px;line-height:1.6;">' +
    '<p style="margin:0 0 6px;color:#5A6A86;font-size:13px;">Leads y seguimiento · del ' + esc(diaCorto(r.desde)) + " al " + esc(diaCorto(r.hasta)) + "</p>" +
    '<p style="margin:0 0 12px;">Buenos días, ' + esc(saludo) + ".</p>" + cuerpo +
    (o.conIA ? '<p style="margin:22px 0 0;font-size:12px;color:#8A96AB;">Los consejos los escribe la IA con los números de la semana; no recibe nombres ni teléfonos de clientes.</p>' : "") +
    "</td></tr></table></td></tr></table></body></html>";
}
