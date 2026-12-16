// Camino del propietario en el chat ARIA (fase 3 de Lomi 2.0): calificar, ofrecer el
// Diagnóstico LO MÁS y dejar pedida la visita con buena luz. Corre el motor real de
// lomaz-nav.js en una caja aislada, sin red.

import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { proximaAccion, validarLead } = require("../api/aria-chat.js");

function motor(){
  const src = leer("lomaz-nav.js");
  const ini = src.indexOf("// === ARIA: Motor de captacion de leads ===");
  const fin = src.indexOf("// === Fin motor ARIA ===");
  assert.ok(ini > 0 && fin > ini);
  const enviados = [];
  const caja = {
    window: {}, location: { pathname: "/vender.html", search: "" }, document: { referrer: "" },
    sessionStorage: { getItem(){ return null; } }, URLSearchParams, crypto: { randomUUID(){ return "sesion-prueba-1234"; } },
    fetch: async function(url, op){ enviados.push(JSON.parse(op.body)); return { ok: true, json: async function(){ return { ok: true }; } }; },
    setTimeout(){ return 0; }, clearTimeout(){}, atob(){ return ""; }, console
  };
  vm.createContext(caja);
  vm.runInContext(src.slice(ini, fin) + "\nthis.resp=resp;this.LEAD=LEAD;", caja);
  return { caja, enviados, async dice(t){ return String(await caja.resp(t)); } };
}

test("propietario que vende: pregunta barrio, ocupación y franja de visita, y la guarda", async () => {
  const m = motor();
  assert.match(await m.dice("Quiero vender mi apartamento"), /nombre/);
  await m.dice("Marta Gómez");
  await m.dice("marta@correo.com");
  assert.match(await m.dice("3105551234"), /área/);
  assert.match(await m.dice("80 m2, 3 habitaciones, 500 millones"), /barrio/);
  assert.match(await m.dice("Cedritos"), /desocupado/);
  const oferta = await m.dice("tiene arrendatario hasta marzo");
  assert.match(oferta, /Diagnóstico LO MÁS/); assert.match(oferta, /luz natural/);
  assert.match(await m.dice("3"), /autorización/);
  const fin = await m.dice("sí");
  assert.match(fin, /confirmar el día de la visita \(sábado en la mañana\)/);
  const L = m.caja.LEAD;
  assert.equal(L.zona, "cedritos"); assert.equal(L.tipo_inmueble, "apartamento");
  assert.equal(L.ocupacion, "Con arrendatario"); assert.equal(L.franja_visita, "Sábado en la mañana");
  const ultimo = m.enviados[m.enviados.length - 1];
  assert.equal(ultimo.lead.franja_visita, "Sábado en la mañana");
});

test("dueño que quiere arrendar su apartamento no se confunde con alguien que busca arriendo ni con venta", async () => {
  const m = motor();
  assert.match(await m.dice("Tengo un apartamento en Suba para arrendar"), /nombre/);
  assert.equal(m.caja.LEAD.intencion, "arriendo"); assert.equal(m.caja.LEAD.propietario, true);
  await m.dice("Pedro Ruiz"); await m.dice("pedro@correo.com");
  assert.match(await m.dice("3001234567"), /canon mensual/);
  assert.match(await m.dice("60 m2 y 2 habitaciones, 2 millones"), /desocupado/);
  assert.match(await m.dice("está desocupado"), /Diagnóstico/);
  await m.dice("solo quiero el análisis");
  assert.equal(m.caja.LEAD.franja_visita, "Sin visita por ahora");
  assert.match(await m.dice("si"), /enviarte el análisis/);
});

test("quien busca arriendo sigue el camino de siempre, sin preguntas de propietario", async () => {
  const m = motor();
  await m.dice("Busco apartamento en arriendo");
  await m.dice("Ana Díaz"); await m.dice("ana@correo.com");
  assert.match(await m.dice("3119998877"), /presupuesto mensual/);
  assert.match(await m.dice("apartamento en Chicó, 3 millones"), /autorización/);
});

test("si no entiende la franja, pide el número una vez y luego guarda lo que dijo", async () => {
  const m = motor();
  await m.dice("quiero vender mi casa en Colina"); await m.dice("Luis Mora"); await m.dice("luis@correo.com");
  await m.dice("3205556677"); await m.dice("200 m2, 4 habitaciones");
  await m.dice("vivo yo con mi familia");
  assert.equal(m.caja.LEAD.ocupacion, "Lo habita el propietario");
  assert.match(await m.dice("el jueves"), /número/);
  assert.match(await m.dice("el jueves"), /autorización/);
  assert.equal(m.caja.LEAD.franja_visita, "el jueves");
});

test("en Contactos queda la próxima acción para hoy (hora de Bogotá)", () => {
  const d = validarLead({ intencion: "venta", nombre: "Marta Gómez", whatsapp: "3105551234", ocupacion: "Desocupado", franja_visita: "Tarde entre semana (2 a 4 p. m.)", consentimiento: true }).datos;
  const tn = { tipo: "propietario", negocio: "venta" };
  assert.deepEqual(proximaAccion(d, tn, new Date("2026-12-17T03:00:00Z")), { proxima_accion: "Confirmar visita de captación · prefiere Tarde entre semana (2 a 4 p. m.)", proxima_fecha: "2026-12-16" });
  assert.match(proximaAccion(Object.assign({}, d, { franja_visita: "Sin visita por ahora" }), tn, new Date()).proxima_accion, /Diagnóstico/);
  assert.deepEqual(proximaAccion(d, { tipo: "comprador" }, new Date()), {});
});
