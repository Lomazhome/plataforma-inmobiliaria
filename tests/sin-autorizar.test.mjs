// Leads que salían «atendidos» sin que al asesor le llegara el aviso (Salomón, 26 dic 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../lomaz-recorrido.js");
const { crearAvisoSinAutorizar, ESPERA } = require("../api/_lib/aviso-sin-autorizar.js");

const AHORA = Date.parse("2026-12-26T21:30:00Z");
const usuarios = { s: "Salomón Mazabell Torres Barrera" };

/* ---------- Aviso cuando contesta y no autoriza ---------- */
function repoFalso(extra){
  const st = { notas: [], envios: [] };
  const conv = { id: "v1", contacto_id: "c1", datos: { autorizacion_pendiente: "interesado" }, atendido_por: "agente", propiedad_actual_id: 7 };
  const repo = Object.assign({
    st,
    async conversacionesSinAutorizar(){ return [conv]; },
    async mensajesDe(){ return [
      { direccion: "salida", herramienta_usada: "auto:primer_mensaje", created_at: "2026-12-26T20:03:00Z" },
      { direccion: "entrada", created_at: "2026-12-26T20:21:00Z" },
      { direccion: "salida", herramienta_usada: "autorizacion_automatica", created_at: "2026-12-26T20:21:30Z" }]; },
    async contactoPorId(){ return { id: "c1", nombre: "Laura Alejandra Ortiz", created_at: "2026-12-26T20:02:46Z", etapa: "contactado", consent_at: null, telefono: "3001112233" }; },
    async actividadesDe(){ return []; },
    async avisoYaEnviado(id, tipo){ return st.notas.some((n) => n.datos.aviso === tipo); },
    async inmueble(){ return { id: 7, titulo: "Apartamento en Mazurén", asesor_id: "s" }; },
    async asesor(id){ return id === "s" ? { id: "s", nombre_completo: "Salomón Mazabell", telefono: "3224141474" } : { id, nombre_completo: "Maria Angelica", telefono: "3003300343" }; },
    async anotarContacto(id, texto, datos){ st.notas.push({ id, texto, datos }); }
  }, extra || {});
  return repo;
}
function enviar(st){ return async function(numero, salidas){ st.envios.push({ numero, salida: salidas[0] }); return ["wamid." + st.envios.length]; }; }

test("si el cliente contestó y no tocó «Autorizo» en 30 minutos, le llega el aviso al asesor y a Angélica, una sola vez", async () => {
  const repo = repoFalso();
  const correr = crearAvisoSinAutorizar({ repo, enviarWhatsapp: enviar(repo.st), ahora: () => new Date(AHORA) });
  const r = await correr({ puedeEnviar: true });
  assert.equal(r.avisados, 1);
  assert.equal(repo.st.envios.length, 2);
  const [a, b] = repo.st.envios.map((x) => x.salida);
  assert.equal(a.nombre, "lead_lomi_asesor");
  assert.equal(a.parametros[0], "Laura", "solo el primer nombre");
  assert.equal(a.parametros[4], "en la ficha", "sin el teléfono");
  assert.match(a.parametros[2], /no ha autorizado/);
  assert.doesNotMatch(a.parametros.join(" "), /3001112233/);
  assert.equal(b.nombre, "lead_lomi_angelica");
  assert.equal(repo.st.notas[0].datos.aviso, "sin_autorizar");
  const r2 = await correr({ puedeEnviar: true });
  assert.equal(r2.avisados, 0, "no repite el aviso");
});

test("no avisa si la conversación sigue viva, si ya autorizó, si el equipo ya le escribió o si es de antes del 22 dic", async () => {
  const casos = [
    { ahora: Date.parse("2026-12-26T20:40:00Z") }, // 18 minutos: sigue la conversación
    { repo: { async contactoPorId(){ return { id: "c1", nombre: "Laura", created_at: "2026-12-26T20:02:46Z", etapa: "contactado", consent_at: "2026-12-26T20:30:00Z" }; } } },
    { repo: { async actividadesDe(){ return [{ usuario_id: "s", tipo: "whatsapp", texto: "Le escribí por WhatsApp", datos: { anotado: "escribi" }, created_at: "2026-12-26T21:00:00Z" }]; } } },
    { repo: { async contactoPorId(){ return { id: "c1", nombre: "Laura", created_at: "2026-12-21T20:02:46Z", etapa: "contactado" }; } } }
  ];
  for(const k of casos){
    const repo = repoFalso(k.repo);
    const r = await crearAvisoSinAutorizar({ repo, enviarWhatsapp: enviar(repo.st), ahora: () => new Date(k.ahora || AHORA) })({ puedeEnviar: true });
    assert.equal(r.avisados, 0); assert.equal(repo.st.envios.length, 0);
  }
  assert.equal(ESPERA, 30 * 60000);
});

test("abrir WhatsApp desde la ficha no cuenta como que el equipo le escribió: el aviso sí sale", async () => {
  const repo = repoFalso({ async actividadesDe(){ return [{ usuario_id: "s", tipo: "whatsapp", texto: "Abrió WhatsApp desde la ficha con el mensaje que sigue el hilo de Lomi", created_at: "2026-12-26T21:00:00Z" }]; } });
  const r = await crearAvisoSinAutorizar({ repo, enviarWhatsapp: enviar(repo.st), ahora: () => new Date(AHORA) })({ puedeEnviar: true });
  assert.equal(r.avisados, 1);
});

/* ---------- Trazo: «le escribió» solo si consta un mensaje ---------- */
const lead = { id: "c2", created_at: "2026-12-24T21:02:33Z", etapa: "nuevo", asesor_id: "s", tipo: "comprador" };
const sinWa = { created_at: "2026-12-24T21:10:19Z", tipo: "sistema", datos: { aviso: "sin_whatsapp", avisado: true, asesor_id: "s", envios: [{ para: "asesor", estado: "leido" }] } };
const abrio = { created_at: "2026-12-24T23:15:45Z", tipo: "whatsapp", usuario_id: "s", texto: "Abrió WhatsApp desde la ficha con el mensaje que sigue el hilo de Lomi" };

test("caso Andres: abrió WhatsApp pero no consta mensaje → no dice «Salomón le escribió»", () => {
  const r = R.pasos(lead, { acts: [sinWa, abrio], msgs: [] }, { ahora: AHORA, usuarios });
  assert.equal(r.pasos[4].hecho, false);
  assert.match(r.pasos[4].detalle, /falta anotar si le escribió/);
  assert.equal(r.grupo, "con_asesor");
  assert.match(r.razon, /abrió WhatsApp .*no consta que le escribió/);
});

test("con un «Le escribí» anotado o un envío confirmado, sí dice que le escribió", () => {
  const anot = { created_at: "2026-12-25T15:00:00Z", tipo: "whatsapp", usuario_id: "s", texto: "Le escribí por WhatsApp", datos: { anotado: "escribi" } };
  const conf = { created_at: "2026-12-25T15:00:00Z", tipo: "whatsapp", usuario_id: "s", texto: "Le escribió por WhatsApp (día 0)", datos: { confirmado: true } };
  for(const a of [anot, conf]){
    const r = R.pasos(lead, { acts: [sinWa, abrio, a], msgs: [] }, { ahora: AHORA, usuarios });
    assert.equal(r.pasos[4].hecho, true); assert.equal(r.pasos[4].n, "Salomón le escribió");
  }
});

test("caso Sebastian: correo del portal leído y nadie le escribió → no sale como atendido", () => {
  const seb = { id: "c3", created_at: "2026-12-23T19:02:44Z", etapa: "contactado", asesor_id: "s", tipo: "comprador" };
  const leido = { created_at: "2026-12-23T19:02:49Z", tipo: "sistema", texto: "Angélica ya le escribió (el correo del portal estaba leído).", datos: { fuente: "portal", correo_leido: "abc" } };
  const r = R.pasos(seb, { acts: [leido], msgs: [] }, { ahora: AHORA, usuarios });
  assert.equal(r.grupo, "sin_lomi");
  assert.match(r.razon, /correo del portal salió leído.*no consta ningún mensaje/);
  assert.ok(!r.pasos.some((p, i) => i > 0 && i < 5 && p.hecho), "ningún paso de escribirle aparece hecho");
});

test("el aviso «sin autorizar» cuenta como «Pasó al asesor» y lo dice", () => {
  const laura = { id: "c4", created_at: "2026-12-26T20:02:46Z", etapa: "contactado", asesor_id: "s" };
  const primero = { created_at: "2026-12-26T20:03:00Z", tipo: "sistema", datos: { aviso: "primer_mensaje" } };
  const aviso = { created_at: "2026-12-26T20:55:00Z", tipo: "sistema", datos: { aviso: "sin_autorizar", asesor_id: "s", envios: [{ para: "asesor", estado: "entregado" }] } };
  const msgs = [{ direccion: "salida", herramienta_usada: "auto:primer_mensaje", created_at: "2026-12-26T20:03:00Z" }, { direccion: "entrada", created_at: "2026-12-26T20:21:00Z" }];
  const r = R.pasos(laura, { acts: [primero, aviso], msgs }, { ahora: AHORA, usuarios });
  assert.equal(r.pasos[3].hecho, true);
  assert.match(r.pasos[3].detalle, /sin autorizar datos/);
  assert.equal(r.grupo, "con_asesor");
});

test("los leads de antes del 22 dic a la 1:37 p. m. se quedan como estaban", () => {
  const viejo = { id: "c5", created_at: "2026-12-18T15:00:00Z", etapa: "contactado", asesor_id: "s" };
  const env = { created_at: "2026-12-18T15:10:00Z", tipo: "whatsapp", usuario_id: "s", texto: "Envió mensaje de WhatsApp (día 0)" };
  const r = R.pasos(viejo, { acts: [env], msgs: [] }, { ahora: AHORA, usuarios });
  assert.equal(r.pasos[4].hecho, true);
});
