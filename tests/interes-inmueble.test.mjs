// Formulario «¿Te interesa este inmueble?»: guarda a la persona en Contactos y avisa al asesor.
// Todo con dependencias falsas: no toca Supabase, ni WhatsApp, ni correos.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { crearManejador, validar, CONSENT_VERSION } = require("../api/interes-inmueble.js");
const { crearAviso, celular } = require("../api/_lib/aviso-asesor.js");
const { aMeta } = require("../api/_lib/canales/whatsapp.js");

const AHORA = new Date("2026-12-12T15:00:00Z");
const bueno = { nombre: "Carla Ruiz Peña", email: "Carla@Correo.com", telefono: "310 555 1234", consent: true, propiedad_id: 12, origen: { fuente: "instagram", utm_campaign: "dorado", pagina: "/propiedad-publica.html?id=12" } };

function mundo(extra){
  const st = Object.assign({
    contactos: [], notas: [], intereses: [], whatsapp: [], correos: [],
    inmuebles: [{ id: 12, titulo: "Apartaestudio frente al Dorado Plaza", tipo_negocio: "venta", tipo_propiedad: "apartaestudio", barrio: "Engativá", estado: "activa", asesor_id: "francy" },
                { id: 13, titulo: "Casa", tipo_negocio: "venta", estado: "pausada", asesor_id: "francy" }],
    asesores: { francy: { id: "francy", nombre_completo: "Francy Lomelin", telefono: "3001112233" } }
  }, extra || {});
  const repo = {
    async inmueble(id){ return st.inmuebles.find(function(p){ return p.id === Number(id); }) || null; },
    async contactoPorTelefono(t){ return st.contactos.find(function(c){ return c.telefono === t.replace(/^57(\d{10})$/, "$1"); }) || null; },
    async guardarContacto(d){
      const tel = d.telefono.replace(/^57(\d{10})$/, "$1"), ya = st.contactos.find(function(c){ return c.telefono === tel; });
      if(ya){ if(!ya.consent_at){ ya.consent_at = d.consent_at; ya.consent_version = d.consent_version; } return ya.id; }
      const c = Object.assign({}, d, { id: "c" + (st.contactos.length + 1), telefono: tel }); st.contactos.push(c); return c.id;
    },
    async actualizarContacto(id, cambios, soloSi){
      const c = st.contactos.find(function(x){ return x.id === id; }), m = /^(\w+)=is\.null$/.exec(soloSi || "");
      if(m && c[m[1]]) return; Object.assign(c, cambios);
    },
    async anotarContacto(id, texto, datos){ st.notas.push({ id: id, texto: texto, datos: datos }); },
    async registrarInteres(id, p, origen){ st.intereses.push({ id: id, p: p, origen: origen }); },
    async asesor(id){ return st.asesores[id] || null; },
    async config(){ return { numero_aviso: "573009998877" }; },
    async avisosDesde(desde, id, p, tope){
      if(!id) return st.avisosHora || 0;
      return st.notas.filter(function(n){ return n.datos && n.datos.aviso === "asesor" && n.id === id && n.datos.propiedad_id === String(p); }).length;
    }
  };
  const avisar = crearAviso({
    repo: repo, ahora: function(){ return AHORA; },
    enviarWhatsapp: async function(a, s){ if(st.waRoto) throw new Error("132001 plantilla sin aprobar"); st.whatsapp.push({ a: a, s: s }); },
    enviarCorreo: async function(c, p){ if(st.correoRoto) throw new Error("resend caído"); st.correos.push({ c: c, p: p }); }
  });
  const manejador = crearManejador({ dependencias: function(){ if(st.sinClave) throw new Error("sin llave"); return { repo: repo, avisar: st.avisar || avisar }; }, enSegundoPlano: null, ahora: function(){ return AHORA; } });
  async function enviar(cuerpo, headers, metodo){
    const res = { headers: {}, setHeader(k, v){ this.headers[k] = v; }, end(t){ this.cuerpo = JSON.parse(t); } };
    await manejador({ method: metodo || "POST", headers: Object.assign({ host: "www.lomazhome.com", origin: "https://www.lomazhome.com" }, headers || {}), body: cuerpo }, res);
    return res;
  }
  return { st: st, enviar: enviar };
}

test("persona nueva: contacto a nombre del asesor del inmueble, con autorización, interés y aviso por los dos canales", async () => {
  const m = mundo(), r = await m.enviar(bueno);
  assert.equal(r.statusCode, 200);
  assert.equal(m.st.contactos.length, 1);
  const c = m.st.contactos[0];
  assert.equal(c.nombre, "Carla Ruiz Peña");
  assert.equal(c.email, "carla@correo.com");
  assert.equal(c.telefono, "3105551234");
  assert.equal(c.asesor_id, "francy");
  assert.equal(c.propiedad_id, "12");
  assert.equal(c.canal, "ficha_propiedad");
  assert.equal(c.fuente, "instagram");
  assert.equal(c.consent_at, AHORA.toISOString());
  assert.equal(c.consent_version, CONSENT_VERSION);
  assert.deepEqual(m.st.intereses, [{ id: "c1", p: 12, origen: "ficha_propiedad" }]);
  assert.equal(m.st.whatsapp[0].a, "573001112233");
  assert.deepEqual(m.st.whatsapp[0].s[0].parametros, ["Apartaestudio frente al Dorado Plaza", "Carla Ruiz Peña", "3105551234"]);
  assert.equal(m.st.whatsapp[0].s[0].boton, "c1");
  assert.deepEqual(m.st.correos, [{ c: "c1", p: 12 }]);
  assert.match(m.st.notas.at(-1).texto, /Aviso enviado a Francy Lomelin por WhatsApp y correo/);
});

test("persona que ya estaba en Contactos: no se duplica, conserva su inmueble y su asesor, y suma el interés", async () => {
  const m = mundo({ contactos: [{ id: "viejo", nombre: "Carla R.", telefono: "3105551234", tipo: "comprador", propiedad_id: "7", asesor_id: "salomon" }] });
  await m.enviar(Object.assign({}, bueno, { telefono: "+57 310 555 1234" }));
  assert.equal(m.st.contactos.length, 1);
  const c = m.st.contactos[0];
  assert.equal(c.nombre, "Carla R.");
  assert.equal(c.propiedad_id, "7");
  assert.equal(c.asesor_id, "salomon");
  assert.ok(c.consent_at, "queda la prueba de la autorización");
  assert.equal(m.st.intereses[0].p, 12);
  assert.match(m.st.notas[0].texto, /Dejó sus datos en la ficha de «Apartaestudio/);
  assert.equal(m.st.whatsapp[0].a, "573001112233", "el aviso va al asesor del inmueble, no al del contacto");
});

test("a un propietario no se le pone como suyo el inmueble que le interesa", async () => {
  const m = mundo({ contactos: [{ id: "dueño", nombre: "Ana", telefono: "3105551234", tipo: "propietario", propiedad_id: null }] });
  await m.enviar(bueno);
  assert.equal(m.st.contactos[0].propiedad_id, null);
});

test("datos incompletos o sin autorización: no se guarda nada y se dice qué campo falla", async () => {
  const casos = [["nombre", { nombre: "Carla" }], ["nombre", { nombre: "visita http://malo.com ya" }], ["email", { email: "carla@correo" }],
                 ["telefono", { telefono: "12345" }], ["telefono", { telefono: "0000000000" }], ["consent", { consent: false }], ["consent", { consent: "true" }], ["propiedad", { propiedad_id: "12 or 1" }]];
  for(const [campo, cambio] of casos){
    const m = mundo(), r = await m.enviar(Object.assign({}, bueno, cambio));
    assert.equal(r.statusCode, 422, JSON.stringify(cambio));
    assert.equal(r.cuerpo.campo, campo, JSON.stringify(cambio));
    assert.equal(m.st.contactos.length + m.st.whatsapp.length + m.st.correos.length, 0);
  }
});

test("teléfonos de otros países y fijos de Colombia sí se aceptan", () => {
  ["+1 (305) 555-0199", "+34 612 345 678", "601 555 1234", "573105551234"].forEach(function(t){ assert.ok(validar(Object.assign({}, bueno, { telefono: t })).datos, t); });
});

test("inmueble pausado o inexistente: no se guarda", async () => {
  for(const id of [13, 999]){ const m = mundo(), r = await m.enviar(Object.assign({}, bueno, { propiedad_id: id })); assert.equal(r.statusCode, 404); assert.equal(m.st.contactos.length, 0); }
});

test("robots y otros sitios: ni contacto ni aviso", async () => {
  const m = mundo();
  assert.equal((await m.enviar(Object.assign({}, bueno, { lh_dejar_vacio: "x" }))).statusCode, 200);
  assert.equal((await m.enviar(bueno, { origin: "https://otro.com" })).statusCode, 403);
  assert.equal((await m.enviar(bueno, {}, "GET")).statusCode, 405);
  assert.equal(m.st.contactos.length + m.st.whatsapp.length, 0);
});

test("WhatsApp sin plantilla aprobada: el asesor se entera por correo; si fallan los dos, queda escrito y se reintenta", async () => {
  const a = mundo({ waRoto: true }); assert.equal((await a.enviar(bueno)).statusCode, 200);
  assert.match(a.st.notas.at(-1).texto, /Francy Lomelin por correo/);
  const b = mundo({ waRoto: true, correoRoto: true }); assert.equal((await b.enviar(bueno)).statusCode, 200);
  assert.match(b.st.notas.at(-1).texto, /No se pudo avisar a Francy Lomelin/);
  b.st.waRoto = b.st.correoRoto = false; await b.enviar(bueno);
  assert.equal(b.st.whatsapp.length, 1);
});

test("el mismo envío repetido no repite el aviso; una avalancha se guarda pero no avisa", async () => {
  const m = mundo(); await m.enviar(bueno); await m.enviar(bueno);
  assert.equal(m.st.whatsapp.length, 1); assert.equal(m.st.correos.length, 1);
  const n = mundo({ avisosHora: 40 }); await n.enviar(bueno);
  assert.equal(n.st.contactos.length, 1); assert.equal(n.st.whatsapp.length, 0);
});

test("asesor sin celular en el perfil: el WhatsApp va al número de avisos de Lomi", async () => {
  const m = mundo({ asesores: { francy: { id: "francy", nombre_completo: "Francy Lomelin", telefono: "" } } });
  await m.enviar(bueno);
  assert.equal(m.st.whatsapp[0].a, "573009998877");
  assert.equal(celular("300 111 2233"), "573001112233");
});

test("si el aviso se cae el visitante igual ve que quedó; si no se pudo guardar, responde 500", async () => {
  const m = mundo({ avisar: async function(){ throw new Error("x"); } }); assert.equal((await m.enviar(bueno)).statusCode, 200);
  assert.equal((await mundo({ sinClave: true }).enviar(bueno)).statusCode, 500);
});

test("plantilla de WhatsApp con el formato de Meta y sin saltos de línea", () => {
  const m = aMeta("573001112233", { tipo: "plantilla", nombre: "nuevo_contacto_web", parametros: ["Apto\n  lindo", "Carla", "310"], boton: "abc" });
  assert.equal(m.type, "template");
  assert.equal(m.template.components[0].parameters[0].text, "Apto lindo");
  assert.deepEqual(m.template.components[1], { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "abc" }] });
});

test("la versión de la autorización es la misma en el formulario, el servidor y la política publicada", () => {
  const politica = leer("politica-de-datos.html").match(/Versión <b>(v\d+-[\d-]+)<\/b>/)[1];
  assert.ok(CONSENT_VERSION.endsWith("política " + politica), CONSENT_VERSION + " no corresponde a la política " + politica);
  assert.ok(leer("lomaz-interes.js").includes("VERSION = '" + CONSENT_VERSION + "'"));
});

test("en la línea de Lomi (sin plantilla del formulario): el aviso inmediato va por correo y el WhatsApp lo manda Lomi al atender", async () => {
  const correos = [], notas = [];
  const avisar = crearAviso({
    repo: { async avisosDesde(){ return 0; }, async asesor(){ return { nombre_completo: "Salomón Mazabell", telefono: "3224141474" }; }, async config(){ return {}; },
            async anotarContacto(id, t, d){ notas.push({ t, d }); } },
    enviarWhatsapp: null,
    enviarCorreo: async function(c, p){ correos.push([c, p]); }
  });
  const r = await avisar("c1", { nombre: "Carla Ruiz", telefono: "3105551234" }, { id: 41, titulo: "Lote en Suba" });
  assert.deepEqual(r.canales, ["correo"]);
  assert.deepEqual(correos, [["c1", 41]]);
  assert.match(notas[0].t, /por correo: interés en «Lote en Suba»\. Lomi le escribe al cliente por WhatsApp/);
  assert.equal(notas[0].d.aviso, "asesor");
});
