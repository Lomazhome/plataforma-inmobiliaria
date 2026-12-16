// Arma el resumen de la mañana: a quién hay que escribirle hoy en Contactos.
// Misma regla que la pestaña «Hoy» de Contactos y el número «Para hoy» del tablero:
//   · mensajes de seguimiento pendientes con fecha de hoy o atrasados,
//   · acciones programadas (próxima fecha) de hoy o atrasadas,
//   · contactos en etapa «nuevo» a los que nadie les ha escrito,
//   · citas de hoy y de mañana (las de mañana, para confirmarlas).
// Solo cuenta contactos que no estén cerrados ni perdidos.
// Por privacidad el correo lleva solo el primer nombre y el enlace a la ficha (que pide sesión).
// Sin dependencias: lo usan la función de Supabase y las pruebas de Node.

export const ZONA = "America/Bogota";
const DIA = 86400000;
export const DIAS_QUIETO = 60;

export function fechaEn(d, zona = ZONA) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function sumarDias(ymd, n) {
  const t = Date.parse(ymd + "T12:00:00Z") + n * DIA;
  return new Date(t).toISOString().slice(0, 10);
}

function diasEntre(desde, hasta) {
  return Math.round((Date.parse(hasta + "T12:00:00Z") - Date.parse(desde + "T12:00:00Z")) / DIA);
}

export function primerNombre(n) {
  return String(n || "").trim().split(/\s+/)[0] || "Sin nombre";
}

const TIPOS = { propietario: "Propietario", comprador: "Comprador", inquilino: "Inquilino", otro: "Otro" };

// datos: { hoy:'YYYY-MM-DD', contactos:[], seguimientos:[], citas:[] }
export function armarResumen(datos) {
  const hoy = datos.hoy, manana = sumarDias(hoy, 1);
  const activos = new Map();
  (datos.contactos || []).forEach(function (c) {
    if (c && c.id && c.etapa !== "cerrado" && c.etapa !== "perdido") activos.set(c.id, c);
  });

  const porContacto = new Map();
  function sumar(c, motivo, fecha) {
    let it = porContacto.get(c.id);
    if (!it) {
      it = { contacto_id: c.id, nombre: primerNombre(c.nombre), tipo: TIPOS[c.tipo] || "Contacto", asesor_id: c.asesor_id || null, motivos: [], atraso: 0 };
      porContacto.set(c.id, it);
    }
    it.motivos.push(motivo);
    const a = fecha ? diasEntre(String(fecha).slice(0, 10), hoy) : 0;
    if (a > it.atraso) it.atraso = a;
  }

  // Varios mensajes atrasados del mismo contacto van en una sola línea: el más antiguo y cuántos más.
  const segsPorContacto = new Map();
  (datos.seguimientos || []).forEach(function (s) {
    const c = activos.get(s.contacto_id);
    if (!c || s.hecho || s.omitido || !s.fecha || String(s.fecha).slice(0, 10) > hoy) return;
    const l = segsPorContacto.get(c.id) || [];
    l.push(s);
    segsPorContacto.set(c.id, l);
  });
  segsPorContacto.forEach(function (lista, id) {
    lista.sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); });
    const resto = lista.length - 1;
    sumar(activos.get(id), "Mensaje de seguimiento del día " + lista[0].dia + (resto > 0 ? " sin enviar, y " + resto + " más" : ""), lista[0].fecha);
  });
  activos.forEach(function (c) {
    if (c.proxima_fecha && String(c.proxima_fecha).slice(0, 10) <= hoy) sumar(c, c.proxima_accion ? String(c.proxima_accion).slice(0, 120) : "Hacer seguimiento", c.proxima_fecha);
  });
  activos.forEach(function (c) {
    if (c.etapa === "nuevo" && !porContacto.has(c.id)) sumar(c, "Escribirle por primera vez", c.created_at ? fechaEn(new Date(c.created_at)) : hoy);
  });

  // Los «nuevo» que llevan más de 60 días sin que nadie les escriba no son tarea del día:
  // van aparte, para decidir si se cierran o se reciclan (regla de 60 días del plan).
  const quietos = [];
  porContacto.forEach(function (it, id) {
    const c = activos.get(id);
    if (c.etapa === "nuevo" && it.motivos.length === 1 && it.motivos[0] === "Escribirle por primera vez" && it.atraso > DIAS_QUIETO) {
      quietos.push(it);
      porContacto.delete(id);
    }
  });
  quietos.sort(function (a, b) { return a.nombre.localeCompare(b.nombre, "es"); });
  const pendientes = Array.from(porContacto.values()).sort(function (a, b) { return b.atraso - a.atraso || a.nombre.localeCompare(b.nombre, "es"); });

  const citasHoy = [], citasManana = [];
  (datos.citas || []).forEach(function (z) {
    if (!z || !z.fecha_hora || /cancel/i.test(z.estado || "")) return;
    const d = fechaEn(new Date(z.fecha_hora));
    const item = {
      titulo: String(z.titulo || "Cita").replace(/\s+/g, " ").trim().slice(0, 80),
      hora: new Intl.DateTimeFormat("es-CO", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(z.fecha_hora)),
      asesor_id: z.asesor_id || null, contacto_id: z.contacto_id || null
    };
    if (d === hoy) citasHoy.push(item); else if (d === manana) citasManana.push(item);
  });

  return { hoy: hoy, pendientes: pendientes, atrasados: pendientes.filter(function (p) { return p.atraso > 0; }).length, citasHoy: citasHoy, citasManana: citasManana,
           quietos: quietos, total: pendientes.length + citasHoy.length + citasManana.length + quietos.length };
}

// Los datos de una sola asesora: sus contactos y sus citas (los seguimientos se filtran solos
// porque armarResumen solo cuenta los de contactos que están en la lista).
export function datosDeAsesora(datos, asesorId) {
  return {
    hoy: datos.hoy,
    contactos: (datos.contactos || []).filter(function (c) { return c && c.asesor_id === asesorId; }),
    seguimientos: datos.seguimientos || [],
    citas: (datos.citas || []).filter(function (z) { return z && z.asesor_id === asesorId; })
  };
}

function esc(t) {
  return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export function fechaLarga(ymd) {
  const d = new Date(ymd + "T12:00:00Z");
  return DIAS[d.getUTCDay()] + " " + d.getUTCDate() + " de " + MESES[d.getUTCMonth()];
}

export function asunto(r) {
  const n = r.pendientes.length;
  const partes = [];
  if (n) partes.push(n + (n === 1 ? " contacto espera" : " contactos esperan") + " tu mensaje");
  if (r.citasHoy.length) partes.push(r.citasHoy.length + (r.citasHoy.length === 1 ? " cita" : " citas") + " hoy");
  return "Hoy en LoMaz: " + (partes.join(" y ") || "todo al día");
}

// nombres: { asesor_id: 'Nombre' } para agrupar cuando el correo va a una sola persona.
export function htmlResumen(r, opciones) {
  const base = (opciones && opciones.base) || "https://www.lomazhome.com";
  const nombres = (opciones && opciones.nombres) || {};
  const saludo = (opciones && opciones.saludo) || "Salomón";
  const fila = function (p) {
    const atraso = p.atraso > 0 ? '<span style="color:#C0392B;font-weight:bold;"> · atrasado ' + p.atraso + (p.atraso === 1 ? " día" : " días") + "</span>" : '<span style="color:#1E8449;"> · hoy</span>';
    const quien = Object.keys(nombres).length ? '<br><span style="color:#5A6A86;font-size:13px;">Lo lleva: ' + esc(nombres[p.asesor_id] || "sin asesora (tú)") + "</span>" : "";
    return '<tr><td style="padding:12px 0;border-bottom:1px solid #E6EAF2;font-size:15px;line-height:1.5;">' +
      "<b>" + esc(p.nombre) + "</b> · " + esc(p.tipo) + atraso + "<br>" + esc(p.motivos.join(" · ")) + quien +
      '</td><td style="padding:12px 0 12px 10px;border-bottom:1px solid #E6EAF2;text-align:right;white-space:nowrap;"><a href="' + base + "/contactos.html?id=" + encodeURIComponent(p.contacto_id) +
      '" style="color:#0D1B2E;background:#C9A96E;text-decoration:none;font-weight:bold;font-size:13px;padding:8px 12px;border-radius:8px;">Abrir</a></td></tr>';
  };
  const citas = function (lista, titulo) {
    if (!lista.length) return "";
    return '<p style="margin:22px 0 6px;font-weight:bold;font-size:15px;">' + titulo + "</p>" +
      lista.map(function (z) { return '<p style="margin:0 0 4px;font-size:15px;">' + esc(z.hora) + " · " + esc(z.titulo) + "</p>"; }).join("");
  };
  const intro = r.pendientes.length
    ? "Hoy " + (r.pendientes.length === 1 ? "te espera 1 contacto" : "te esperan " + r.pendientes.length + " contactos") + (r.atrasados ? ", " + r.atrasados + (r.atrasados === 1 ? " de ellos atrasado" : " de ellos atrasados") : "") + ". Cada botón abre su ficha con el mensaje listo para WhatsApp."
    : "No hay seguimientos pendientes en Contactos.";
  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:#F4F6FA;font-family:Arial,Helvetica,sans-serif;color:#12233F;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;padding:28px 14px;"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:14px;overflow:hidden;">' +
    '<tr><td style="background:#0D1B2E;padding:20px 28px;font-family:Georgia,serif;font-size:22px;color:#FFFFFF;">Lo<i style="color:#C9A96E;">Maz</i> Home</td></tr>' +
    '<tr><td style="padding:26px 28px 6px;font-size:16px;line-height:1.6;">' +
    '<p style="margin:0 0 6px;color:#5A6A86;font-size:13px;">' + esc(fechaLarga(r.hoy).replace(/^./, function (l) { return l.toUpperCase(); })) + "</p>" +
    '<p style="margin:0 0 12px;">Buenos días, ' + esc(saludo) + ".</p>" +
    '<p style="margin:0 0 10px;">' + intro + "</p>" +
    (r.pendientes.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + r.pendientes.map(fila).join("") + "</table>" : "") +
    citas(r.citasHoy, "Citas de hoy") + citas(r.citasManana, "Citas de mañana (para confirmar hoy)") +
    ((r.quietos || []).length ? '<p style="margin:22px 0 6px;font-weight:bold;font-size:15px;">Más de 60 días sin que nadie les escriba</p>' +
      '<p style="margin:0 0 4px;font-size:15px;">' + r.quietos.map(function (q) { return '<a href="' + base + "/contactos.html?id=" + encodeURIComponent(q.contacto_id) + '" style="color:#12233F;">' + esc(q.nombre) + "</a>"; }).join(", ") +
      '. Decide en su ficha si les escribes o los marcas como perdidos.</p>' : "") +
    '<p style="margin:24px 0 8px;"><a href="' + base + '/contactos.html" style="display:inline-block;background:#0D1B2E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:10px;">Abrir la lista de hoy</a></p>' +
    '</td></tr><tr><td style="padding:16px 28px 26px;font-size:12px;line-height:1.6;color:#5A6A86;">Este resumen sale de Contactos. Cuando envías u omites un mensaje desde ahí, ya no vuelve a aparecer.</td></tr>' +
    "</table></td></tr></table></body></html>";
}
