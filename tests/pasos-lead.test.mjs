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
  assert.match(r.razon, /^Angélica ya le escribió hace 3 días; aún no tiene cita \(ni en el calendario ni en Contactos\)\.$/);
  assert.equal(R.pasos(Object.assign({}, base, { etapa: "perdido", motivo_perdida: "Descartado: otra inmobiliaria o agente." }), {}, { ahora: AHORA }).razon, "Descartado: otra inmobiliaria o agente.");
});

test("informe de conjunto: cuenta respuestas, el por qué, tiempos, asesores y lo que necesita atención", () => {
  const ahora = Date.parse("2026-12-22T22:00:00Z");
  const U = { s: "Salomón Mazabell" };
  const mk = (id, extra) => Object.assign({ id, created_at: "2026-12-22T19:00:00Z", etapa: "contactado", asesor_id: "s", tipo: "inquilino", canal: "fincaraiz", nombre: "Cliente " + id }, extra || {});
  const pm = at => ({ created_at: at, datos: { aviso: "primer_mensaje" } });
  const sal = at => ({ direccion: "salida", herramienta_usada: "auto:primer_mensaje", created_at: at });
  const leads = [mk("a"), mk("b"), mk("c"), mk("yo", { telefono: "3224141474" })];
  const datos = {
    a: { acts: [pm("2026-12-22T19:10:00Z")], msgs: [sal("2026-12-22T19:10:00Z")] },
    b: { acts: [pm("2026-12-22T19:10:00Z"), { created_at: "2026-12-22T19:40:00Z", datos: { aviso: "lomi", asesor_id: "s" } }],
         msgs: [sal("2026-12-22T19:10:00Z"), { direccion: "entrada", created_at: "2026-12-22T19:30:00Z" }] },
    c: { acts: [pm("2026-12-22T19:10:00Z"), { created_at: "2026-12-22T19:40:00Z", datos: { aviso: "lomi", asesor_id: "s" } }, { created_at: "2026-12-22T20:40:00Z", tipo: "whatsapp", usuario_id: "s" }],
         msgs: [sal("2026-12-22T19:10:00Z"), { direccion: "entrada", created_at: "2026-12-22T19:20:00Z" }] },
    yo: { acts: [], msgs: [] }
  };
  const ps = {}; leads.forEach(c => { ps[c.id] = R.pasos(c, datos[c.id], { ahora, usuarios: U }); });
  const inf = R.informe(leads, ps, { ahora, excluir: c => c.telefono === "3224141474" });
  assert.equal(inf.total, 3);
  assert.deepEqual([inf.lomi, inf.contestaron, inf.pasaron, inf.asesor], [3, 2, 2, 1]);
  assert.deepEqual(inf.grupos, { esperando: 1, con_asesor: 1, sin_cita: 1 });
  assert.equal(R.duracion(inf.tiempos.lomi), "10 minutos");
  assert.equal(R.duracion(inf.tiempos.respuesta), "15 minutos");
  assert.equal(R.duracion(inf.tiempos.asesor), "1 hora");
  assert.deepEqual(inf.asesores["Salomón"], { nombre: "Salomón", leads: 3, sinEscribir: 1, sinCita: 1, conCita: 0, faltaAnotar: 0 });
  assert.equal(inf.atencion.length, 1);
  assert.equal(inf.atencion[0].id, "b");
  assert.match(inf.atencion[0].razon, /Lomi se lo pasó a Salomón hace 2 horas; Salomón aún no le escribe/);
  const html = R.htmlInforme(inf, null, { abrir: "abrir" });
  assert.match(html, /3 leads<\/b> · 2 contestaron \(67 % de a los que Lomi les escribió\)/);
  assert.match(html, /onclick="abrir\('b'\);return false"/);
  assert.match(R.htmlInforme(inf, null, { compacto: true }), /Necesitan atención ahora/);
  assert.doesNotMatch(R.htmlInforme(inf, null, { compacto: true }), /Por asesor/);
});

test("le falta anotar: 24 horas sin nada del asesor, o la cita pasó sin anotar cómo le fue", () => {
  const H = 3600000, ahora = Date.parse("2026-12-24T20:00:00Z");
  const base = { asesor: "salomón", pasos: [] };
  assert.equal(R.faltaAnotar(Object.assign({}, base, { grupo: "sin_cita", ultimoEquipo: new Date(ahora - 30 * H).toISOString() }), ahora), "Salomón no anota nada de este lead hace más de 24 horas");
  assert.equal(R.faltaAnotar(Object.assign({}, base, { grupo: "sin_cita", ultimoEquipo: new Date(ahora - 2 * H).toISOString() }), ahora), "");
  assert.equal(R.faltaAnotar(Object.assign({}, base, { grupo: "con_cita", cita: new Date(ahora - 5 * H).toISOString(), ultimoEquipo: new Date(ahora - 30 * H).toISOString() }), ahora), "La cita ya pasó y Salomón no ha anotado cómo le fue");
  assert.equal(R.faltaAnotar(Object.assign({}, base, { grupo: "con_cita", cita: new Date(ahora + 5 * H).toISOString(), ultimoEquipo: null }), ahora), "");
  assert.equal(R.faltaAnotar(Object.assign({}, base, { grupo: "con_lomi" }), ahora), "");
  assert.ok(R.ANOTAR.length >= 5 && R.ANOTAR.every(a => a.k && a.n && a.tipo && a.texto));
  assert.match(R.htmlAnotar("anotar", "x1"), /anotar\('x1','llame',this\)/);
});

test("lead con cita en el calendario sin haberle contestado a Lomi: va en «Con cita», no «esperando»", () => {
  const S = "u-salo";
  const c = { id: "o", nombre: "Oscar", tipo: "inquilino", etapa: "cita", created_at: "2026-12-22T23:02:08Z", asesor_id: S, propiedad_id: "40" };
  const d = { acts: [{ created_at: "2026-12-22T23:10:04Z", tipo: "sistema", datos: { aviso: "primer_mensaje" } }, { created_at: "2026-12-23T00:55:21Z", tipo: "sistema", usuario_id: S, datos: { aviso: "cita_calendario" } }],
    citas: [{ fecha_hora: "2026-12-23T15:00:00Z" }], segs: [], convs: [{ id: "v" }], msgs: [{ direccion: "salida", herramienta_usada: "auto:primer_mensaje", created_at: "2026-12-22T23:10:05Z" }] };
  const x = R.pasos(c, d, { ahora: Date.parse("2026-12-23T01:10:00Z"), usuarios: { [S]: "Salomón Mazabell" } });
  assert.equal(x.grupo, "con_cita");
  assert.ok(x.pasos[5].hecho);
  assert.ok(x.pasos[2].salto && x.pasos[3].salto);
  assert.equal(x.cita, "2026-12-23T15:00:00Z");
});
