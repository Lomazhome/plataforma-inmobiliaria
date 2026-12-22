// Línea de 7 pasos de cada lead (Contactos y Seguimiento): en qué va y por qué.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../lomaz-recorrido.js");

const AHORA = Date.parse("2026-12-22T18:05:00Z"); // 1:05 p. m. en Bogotá
const usuarios = { s: "Salomón Mazabell Torres Barrera", a: "Maria Angelica Vargas" };
const base = { id: "c1", created_at: "2026-12-22T17:12:00Z", etapa: "contactado", asesor_id: "s", tipo: "inquilino" };
const primero = { created_at: "2026-12-22T17:20:00Z", tipo: "sistema", datos: { aviso: "primer_mensaje" } };
const salida = { direccion: "salida", herramienta_usada: "auto:primer_mensaje", created_at: "2026-12-22T17:20:00Z" };

test("Lomi le escribió y el cliente no contesta: va en «Esperando al cliente»", () => {
  const r = R.pasos(base, { acts: [primero], msgs: [salida] }, { ahora: AHORA, usuarios });
  assert.equal(r.actual, 2);
  assert.equal(r.grupo, "esperando");
  assert.match(r.razon, /Lomi le escribió hace 45 min y el cliente aún no contesta/);
  assert.deepEqual(r.pasos.map(p => p.hecho), [true, true, false, false, false, false, false]);
});

test("dos mensajes sin respuesta y la marca de Lomi: «Sin respuesta»", () => {
  const segundo = { created_at: "2026-12-22T19:20:00Z", datos: { aviso: "segundo_mensaje" } };
  const sin = { created_at: "2026-12-23T19:20:00Z", datos: { aviso: "sin_respuesta" } };
  const r = R.pasos(base, { acts: [primero, segundo, sin], msgs: [salida] }, { ahora: Date.parse("2026-12-23T20:00:00Z"), usuarios });
  assert.equal(r.grupo, "sin_respuesta");
  assert.match(r.razon, /No contestó los 2 mensajes de Lomi \(12:20 p\. m\. y 2:20 p\. m\.\)/);
});

test("Lomi se lo pasó al asesor y Meta dice que lo leyó: falta que el asesor le escriba", () => {
  const entrada = { direccion: "entrada", created_at: "2026-12-22T17:30:00Z" };
  const pase = { created_at: "2026-12-22T17:40:00Z", datos: { aviso: "lomi", asesor_id: "s", envios: [{ para: "asesor", estado: "leido" }] } };
  const r = R.pasos(base, { acts: [primero, pase], msgs: [salida, entrada] }, { ahora: AHORA, usuarios });
  assert.equal(r.grupo, "con_asesor");
  assert.equal(r.pasos[3].n, "Pasó a Salomón");
  assert.match(r.razon, /Lomi se lo pasó a Salomón hace 25 min \(lo leyó\); Salomón aún no le escribe/);
  const html = R.htmlPasos(r);
  assert.match(html, /<li class="ya"[^>]*><i><\/i><span>Asesor le escribió/);
});

test("el cliente escribió primero, el asesor ya le escribió y tiene cita", () => {
  const entrada = { direccion: "entrada", created_at: "2026-12-22T15:00:00Z" };
  const pase = { created_at: "2026-12-22T15:10:00Z", datos: { aviso: "lomi", asesor_id: "s" } };
  const hilo = { created_at: "2026-12-22T15:20:00Z", tipo: "whatsapp", usuario_id: "s" };
  const r = R.pasos(Object.assign({}, base, { etapa: "cita" }), { acts: [pase, hilo], msgs: [entrada], citas: [{ fecha_hora: "2026-12-26T16:00:00Z" }] }, { ahora: AHORA, usuarios });
  assert.equal(r.pasos[1].n, "Escribió a Lomi");
  assert.equal(r.grupo, "con_cita");
  assert.match(r.razon, /Tiene cita el 26 dic 11:00 a\. m\.; falta cerrar/);
});

test("sin WhatsApp: salta los pasos de Lomi y queda con el asesor", () => {
  const sin = { created_at: "2026-12-22T13:10:00Z", datos: { aviso: "sin_whatsapp", motivo: "su número no tiene WhatsApp", avisado: true, asesor_id: "s" } };
  const r = R.pasos(Object.assign({}, base, { etapa: "nuevo" }), { acts: [sin], msgs: [] }, { ahora: AHORA, usuarios });
  assert.equal(r.pasos[1].n, "Sin WhatsApp");
  assert.equal(r.grupo, "con_asesor");
});

test("descartado y nuevo sin mensaje de Lomi", () => {
  assert.equal(R.pasos(Object.assign({}, base, { etapa: "perdido", motivo_perdida: "Descartado: no contestó" }), {}, { ahora: AHORA }).grupo, "descartado");
  const r = R.pasos(Object.assign({}, base, { etapa: "nuevo" }), {}, { ahora: AHORA });
  assert.equal(r.grupo, "sin_lomi");
  assert.match(r.razon, /Lomi todavía no le escribe\. Llegó hace 53 min/);
});

test("lead que el equipo atendió sin Lomi: los pasos de Lomi no aplican y Angélica se llama Angélica", () => {
  const hilo = { created_at: "2026-12-19T15:20:00Z", tipo: "whatsapp", usuario_id: "49002dcd-76db-428e-b379-d510b522b984" };
  const r = R.pasos(Object.assign({}, base, { created_at: "2026-12-19T15:00:00Z", asesor_id: "49002dcd-76db-428e-b379-d510b522b984" }), { acts: [hilo], msgs: [] },
    { ahora: AHORA, usuarios: { "49002dcd-76db-428e-b379-d510b522b984": "Maria Angelica Vargas Lomelin" } });
  assert.deepEqual(r.pasos.map(p => p.salto ? "~" : p.hecho ? "x" : "o").join(""), "x~~~xoo");
  assert.equal(r.grupo, "sin_cita");
  assert.match(r.razon, /^Angélica ya le escribió hace 3 días; falta agendar la cita\.$/);
  assert.equal(R.pasos(Object.assign({}, base, { etapa: "perdido", motivo_perdida: "Descartado: otra inmobiliaria o agente." }), {}, { ahora: AHORA }).razon, "Descartado: otra inmobiliaria o agente.");
});
