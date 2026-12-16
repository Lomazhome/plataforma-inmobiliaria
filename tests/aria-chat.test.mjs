// Chat ARIA de la web: guarda cada conversación sin datos de contacto y, si la persona autoriza,
// la pasa a Contactos con la conversación completa en su historial.
// Todo con dependencias falsas: no toca Supabase.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { crearManejador, validarLead, anonimizar, tipoYNegocio, CONSENT_VERSION } = require("../api/aria-chat.js");

const AHORA = new Date("2026-12-16T18:00:00Z");
const chat = [
  { de: "cliente", texto: "Quiero vender mi apartamento en Cedritos", ts: 1765900000000 },
  { de: "aria", texto: "¡Perfecto! ¿Cuál es tu nombre?", ts: 1765900001000 },
  { de: "cliente", texto: "Soy Marta Gómez, mi correo es marta@correo.com y mi WhatsApp 310 555 1234", ts: 1765900002000 },
  { de: "cliente", texto: "sí", ts: 1765900003000 }
];
const lead = { intencion: "venta", nombre: "Marta Gómez", email: "Marta@Correo.com", whatsapp: "3105551234", zona: "cedritos", tipo_inmueble: "apartamento", habitaciones: 3, area_m2: 80, precio_esperado: "80 m2, 3 habitaciones, 500 millones", consentimiento: true };

function mundo(extra){
  const st = Object.assign({ chats: {}, contactos: [], notas: [] }, extra || {});
  const repo = {
    async guardarChatWeb(sesion, mensajes, pagina){ if(st.roto) throw new Error("caído"); st.chats[sesion] = { mensajes: mensajes, pagina: pagina }; return "x"; },
    async guardarContacto(d){
      const ya = st.contactos.find(function(c){ return c.telefono === d.telefono; });
      if(ya){ if(!ya.consent_at){ ya.consent_at = d.consent_at; ya.consent_version = d.consent_version; } return ya.id; }
      const c = Object.assign({}, d, { id: "c" + (st.contactos.length + 1) }); st.contactos.push(c); return c.id;
    },
    async anotarContacto(id, texto, datos){ st.notas.push({ id: id, texto: texto, datos: datos }); }
  };
  const manejador = crearManejador({ dependencias: function(){ return { repo: repo }; }, ahora: function(){ return AHORA; } });
  async function enviar(cuerpo, headers, metodo){
    const res = { headers: {}, setHeader(k, v){ this.headers[k] = v; }, end(t){ this.cuerpo = JSON.parse(t); } };
    await manejador({ method: metodo || "POST", headers: Object.assign({ host: "www.lomazhome.com", origin: "https://www.lomazhome.com" }, headers || {}), body: cuerpo }, res);
    return res;
  }
  return { st: st, enviar: enviar };
}

test("sin datos: guarda el chat sin correo, teléfono ni nombre, y no crea contacto", async () => {
  const m = mundo();
  const r = await m.enviar({ sesion: "sesion-123456", mensajes: chat, origen: { pagina: "/index.html" }, ocultar: "Marta Gómez" });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.cuerpo, { ok: true, contacto: false });
  const t = m.st.chats["sesion-123456"].mensajes.map(function(x){ return x.texto; }).join(" ");
  assert.doesNotMatch(t, /marta|gómez|310|5551234|correo\.com/i);
  assert.match(t, /\[nombre\]/); assert.match(t, /\[correo\]/); assert.match(t, /\[teléfono\]/);
  assert.match(t, /Cedritos/);
  assert.equal(m.st.contactos.length, 0);
});

test("con autorización: crea el contacto como propietario, con la prueba de la autorización y el chat en su historial", async () => {
  const m = mundo();
  const r = await m.enviar({ sesion: "sesion-abcdefgh", mensajes: chat, lead: lead, origen: { pagina: "/index.html", fuente: "instagram", utm_campaign: "cedritos" } });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.cuerpo, { ok: true, contacto: true });
  const c = m.st.contactos[0];
  assert.equal(c.tipo, "propietario"); assert.equal(c.negocio, "venta");
  assert.equal(c.canal, "chat_aria"); assert.equal(c.fuente, "instagram"); assert.equal(c.utm_campaign, "cedritos");
  assert.equal(c.telefono, "3105551234"); assert.equal(c.email, "marta@correo.com");
  assert.equal(c.zona, "cedritos"); assert.equal(c.habitaciones, 3); assert.equal(c.m2, 80);
  assert.equal(c.consent_at, AHORA.toISOString()); assert.equal(c.consent_version, CONSENT_VERSION); assert.equal(c.consent_canal, "chat_aria");
  const n = m.st.notas[0];
  assert.equal(n.id, c.id); assert.equal(n.datos.canal, "chat_aria"); assert.equal(n.datos.mensajes.length, 4);
  assert.match(n.datos.mensajes[2].texto, /marta@correo\.com/); // con autorización, el historial lleva la conversación completa
  // y la copia para análisis sigue sin datos de contacto
  assert.doesNotMatch(JSON.stringify(m.st.chats["sesion-abcdefgh"]), /marta|3105551234/i);
});

test("mismo teléfono: no duplica el contacto, le suma la conversación", async () => {
  const m = mundo({ contactos: [{ id: "c9", telefono: "3105551234", nombre: "Marta", consent_at: null }] });
  await m.enviar({ sesion: "sesion-abcdefgh", mensajes: chat, lead: lead });
  assert.equal(m.st.contactos.length, 1);
  assert.equal(m.st.contactos[0].consent_version, CONSENT_VERSION);
  assert.equal(m.st.notas[0].id, "c9");
});

test("sin «sí» a la autorización no se crea contacto", async () => {
  const m = mundo();
  const r = await m.enviar({ sesion: "sesion-abcdefgh", mensajes: chat, lead: Object.assign({}, lead, { consentimiento: false }) });
  assert.equal(r.statusCode, 422);
  assert.equal(m.st.contactos.length, 0);
});

test("rechaza otro sitio, sesión rara, chat vacío y otro método", async () => {
  const m = mundo();
  assert.equal((await m.enviar({ sesion: "sesion-123456", mensajes: chat }, { origin: "https://otro.com" })).statusCode, 403);
  assert.equal((await m.enviar({ sesion: "x", mensajes: chat })).statusCode, 400);
  assert.equal((await m.enviar({ sesion: "sesion-123456", mensajes: [] })).statusCode, 400);
  assert.equal((await m.enviar({}, {}, "GET")).statusCode, 405);
});

test("si Supabase falla responde 500 (el navegador guarda directo para no perder a la persona)", async () => {
  const m = mundo({ roto: true });
  assert.equal((await m.enviar({ sesion: "sesion-123456", mensajes: chat, lead: lead })).statusCode, 500);
});

test("validar y clasificar", () => {
  assert.equal(validarLead(Object.assign({}, lead, { whatsapp: "12345" })).campo, "whatsapp");
  assert.equal(validarLead(Object.assign({}, lead, { email: "malo@" })).campo, "email");
  assert.ok(validarLead(Object.assign({}, lead, { email: null })).datos);
  assert.deepEqual(tipoYNegocio({ intencion: "compra" }), { tipo: "comprador", negocio: "venta" });
  assert.deepEqual(tipoYNegocio({ intencion: "arriendo" }), { tipo: "inquilino", negocio: "arriendo" });
  assert.deepEqual(tipoYNegocio({ intencion: "arriendo", propietario: true }), { tipo: "propietario", negocio: "arriendo" });
  assert.equal(anonimizar("Llámame al +57 300 123 4567 o a juan@x.co, hab 3 y 80 m2", ""), "Llámame al [teléfono] o a [correo], hab 3 y 80 m2");
});

test("el chat de la web llama al servidor, guarda las respuestas de ARIA y ya no usa leads_aria", () => {
  const nav = leer("lomaz-nav.js");
  assert.match(nav, /\/api\/aria-chat/);
  assert.match(nav, /HIST\.push\(\{who:'aria'/);
  assert.doesNotMatch(nav, /leads_aria/);
  assert.match(nav, /politica-de-datos\.html/);
  assert.match(leer("contactos.html"), /chat_aria/);
});
