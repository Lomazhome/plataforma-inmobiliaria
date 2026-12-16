// Resumen de la mañana: a quién hay que escribirle hoy en Contactos. Sin tocar Supabase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { datosDeAsesora, armarResumen, htmlResumen, asunto, fechaEn, fechaLarga } from "../supabase/functions/resumen-seguimientos/armar.js";

const hoy = "2026-12-16";
const contactos = [
  { id: "a", nombre: "Marta Gómez", tipo: "propietario", etapa: "contactado", asesor_id: null, created_at: "2026-12-01T15:00:00Z" },
  { id: "b", nombre: "Luis Pérez", tipo: "comprador", etapa: "nuevo", asesor_id: "x", created_at: "2026-12-14T15:00:00Z" },
  { id: "c", nombre: "Ana Ruiz", tipo: "inquilino", etapa: "cita", proxima_fecha: "2026-12-16", proxima_accion: "Mandarle opciones", created_at: "2026-12-10T15:00:00Z" },
  { id: "d", nombre: "Cerrado Total", tipo: "comprador", etapa: "cerrado", created_at: "2026-11-01T15:00:00Z" },
  { id: "e", nombre: "Futuro Lejano", tipo: "otro", etapa: "contactado", proxima_fecha: "2026-12-20", created_at: "2026-12-10T15:00:00Z" }
];
const seguimientos = [
  { contacto_id: "a", dia: 3, fecha: "2026-12-04", hecho: false, omitido: false },
  { contacto_id: "a", dia: 7, fecha: "2026-12-08", hecho: false, omitido: false },
  { contacto_id: "b", dia: 1, fecha: "2026-12-15", hecho: false, omitido: false },
  { contacto_id: "d", dia: 1, fecha: "2026-12-01", hecho: false, omitido: false },
  { contacto_id: "e", dia: 14, fecha: "2026-12-24", hecho: false, omitido: false },
  { contacto_id: "c", dia: 0, fecha: "2026-12-10", hecho: true, omitido: false }
];
const citas = [
  { titulo: "CITA PINAR", estado: "Programada", fecha_hora: "2026-12-16T15:00:00Z" },
  { titulo: "CAPTACIÓN COTA", estado: "Programada", fecha_hora: "2026-12-17T14:00:00Z" },
  { titulo: "Vieja", estado: "Cancelada", fecha_hora: "2026-12-16T16:00:00Z" }
];

test("junta por contacto, ordena por atraso y deja fuera cerrados y futuros", () => {
  const r = armarResumen({ hoy, contactos, seguimientos, citas });
  assert.deepEqual(r.pendientes.map((p) => p.contacto_id), ["a", "b", "c"]);
  assert.equal(r.pendientes[0].atraso, 12);
  assert.equal(r.pendientes[0].motivos.length, 1);
  assert.equal(r.pendientes[0].motivos[0], "Mensaje de seguimiento del día 3 sin enviar, y 1 más");
  assert.equal(r.pendientes[0].nombre, "Marta");
  assert.equal(r.pendientes[2].atraso, 0);
  assert.equal(r.atrasados, 2);
});

test("un contacto nuevo sin mensajes aparece para escribirle por primera vez", () => {
  const r = armarResumen({ hoy, contactos: [{ id: "n", nombre: "Nuevo Uno", tipo: "comprador", etapa: "nuevo", created_at: "2026-12-16T13:00:00Z" }], seguimientos: [], citas: [] });
  assert.equal(r.pendientes.length, 1);
  assert.equal(r.pendientes[0].motivos[0], "Escribirle por primera vez");
});

test("citas de hoy y de mañana en hora de Bogotá; las canceladas no", () => {
  const r = armarResumen({ hoy, contactos, seguimientos, citas });
  assert.equal(r.citasHoy.length, 1);
  assert.equal(r.citasManana.length, 1);
  assert.match(r.citasHoy[0].hora, /10:00/);
});

test("el correo solo lleva primer nombre y enlaces a la ficha", () => {
  const r = armarResumen({ hoy, contactos, seguimientos, citas });
  const h = htmlResumen(r, { nombres: { x: "Francy" } });
  assert.ok(!h.includes("Gómez"));
  assert.ok(h.includes("contactos.html?id=a"));
  assert.ok(h.includes("Lo lleva: Francy"));
  assert.match(asunto(r), /3 contactos esperan tu mensaje y 1 cita hoy/);
});

test("escapa nombres con HTML", () => {
  const r = armarResumen({ hoy, contactos: [{ id: "z", nombre: "<b>x</b>", etapa: "nuevo", created_at: "2026-12-16T13:00:00Z" }], seguimientos: [], citas: [] });
  assert.ok(!htmlResumen(r).includes("<b>x</b>"));
});

test("fechas en Bogotá", () => {
  assert.equal(fechaEn(new Date("2026-12-17T03:00:00Z")), "2026-12-16");
  assert.equal(fechaLarga("2026-12-16"), "miércoles 16 de diciembre");
});

test("los nuevos de más de 60 días van aparte y no cuentan en el asunto", () => {
  const r = armarResumen({ hoy, contactos: [
    { id: "v", nombre: "Viejo Quieto", tipo: "comprador", etapa: "nuevo", created_at: "2026-06-11T13:00:00Z" },
    { id: "n", nombre: "Nuevo Reciente", tipo: "comprador", etapa: "nuevo", created_at: "2026-12-15T13:00:00Z" }
  ], seguimientos: [], citas: [] });
  assert.deepEqual(r.pendientes.map((p) => p.contacto_id), ["n"]);
  assert.deepEqual(r.quietos.map((p) => p.contacto_id), ["v"]);
  assert.match(asunto(r), /^Hoy en LoMaz: 1 contacto espera tu mensaje$/);
  assert.ok(htmlResumen(r).includes("Más de 60 días"));
});

test("el correo de una asesora solo lleva sus contactos y sus citas", () => {
  const datos = { hoy, contactos: [
    { id: "a", nombre: "Ana Pérez", tipo: "comprador", etapa: "contactado", asesor_id: "f", proxima_fecha: hoy },
    { id: "b", nombre: "Beto Ruiz", tipo: "comprador", etapa: "contactado", asesor_id: "m", proxima_fecha: hoy },
    { id: "c", nombre: "Caro Gil", tipo: "comprador", etapa: "contactado", asesor_id: null, proxima_fecha: hoy }
  ], seguimientos: [{ contacto_id: "b", dia: 3, fecha: hoy, hecho: false, omitido: false }],
  citas: [{ titulo: "Visita", fecha_hora: "2026-12-16T20:00:00Z", asesor_id: "f" }, { titulo: "Otra", fecha_hora: "2026-12-16T21:00:00Z", asesor_id: "m" }] };
  const r = armarResumen(datosDeAsesora(datos, "f"));
  assert.deepEqual(r.pendientes.map((p) => p.contacto_id), ["a"]);
  assert.deepEqual(r.citasHoy.map((z) => z.titulo), ["Visita"]);
  const html = htmlResumen(r, { saludo: "Francy" });
  assert.ok(html.includes("Buenos días, Francy."));
  assert.ok(!html.includes("Lo lleva"));
  assert.ok(!html.includes("Beto"));
});
