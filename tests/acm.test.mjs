// ACM rápido (acm.html): el motor de cálculo y la limpieza de lo que devuelve la búsqueda en los portales.
// Sin internet: las respuestas de Claude son de mentira.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ACM = require("../lomaz-acm-motor.js");
const { interno } = require("../api/acm-comparables.js");

const sujeto = { area: 60, estrato: 4, operacion: "venta" };
const c = (precio, area, extra) => Object.assign({ id: String(precio) + area, fuente: "fincaraiz", precio, area, estrato: 4, incluido: true }, extra || {});

test("motor: promedio, rango y descuento del 5 % por negociación en venta", () => {
  const E = ACM.evaluar(sujeto, [c(300e6, 60), c(310e6, 60), c(290e6, 60)]);
  assert.equal(E.ok, true);
  assert.equal(E.utiles, 3);
  assert.equal(Math.round(E.prom), 4750000);            // 5.000.000 × 0,95
  assert.equal(E.vcom, 285000000);
  assert.ok(E.vmin < E.vcom && E.vcom < E.vmax);
  assert.equal(E.homogenea, true);
});

test("motor: en arriendo se toma el canon publicado", () => {
  const E = ACM.evaluar({ area: 50, estrato: 3, operacion: "arriendo" }, [c(1500000, 50, { estrato: 3 }), c(1600000, 50, { estrato: 3 }), c(1400000, 50, { estrato: 3 })]);
  assert.equal(E.vcom, 1500000);
});

test("motor: aparta área muy distinta, otro estrato, lo que quitó el asesor y lo incompleto", () => {
  const E = ACM.evaluar(sujeto, [c(300e6, 60), c(310e6, 60), c(290e6, 60), c(600e6, 120), c(300e6, 60, { estrato: 3 }), c(300e6, 61, { incluido: false }), c(0, 60), c(305e6, 62, { estrato: null })]);
  const por = (e) => E.comps.filter((x) => x.r.estado === e).length;
  assert.equal(por("area"), 1);
  assert.equal(por("estrato"), 1);
  assert.equal(por("quitado"), 1);
  assert.equal(por("incompleto"), 1);
  assert.equal(E.utiles, 4);                              // el de estrato sin dato sí cuenta
  const con = ACM.evaluar(sujeto, E.comps, { otrosEstratos: true });
  assert.equal(con.utiles, 5);
});

test("motor: con cinco o más avisos aparta el atípico", () => {
  const E = ACM.evaluar(sujeto, [c(300e6, 60), c(305e6, 60), c(295e6, 60), c(310e6, 60), c(298e6, 60), c(520e6, 60)]);
  assert.equal(E.comps.filter((x) => x.r.estado === "atipico").length, 1);
  assert.equal(E.utiles, 5);
});

test("motor: con menos de tres avisos útiles no da cifra", () => {
  const E = ACM.evaluar(sujeto, [c(300e6, 60), c(310e6, 60)]);
  assert.equal(E.ok, false);
  assert.equal(E.vcom, undefined);
});

test("motor: barrios se comparan sin tildes ni orden", () => {
  assert.equal(ACM.mismoBarrio("Suba Pinar", ["Pinar de Suba", "Campanella"]), true);
  assert.equal(ACM.mismoBarrio("Chapinero Alto", ["Pinar de Suba"]), false);
  assert.equal(ACM.mismoBarrio("", ["Pinar de Suba"]), false);
});

test("servidor: revisa el pedido y quita torre y apartamento de la dirección", () => {
  const bien = interno.leerPedido({ portal: "fincaraiz", operacion: "venta", tipo: "apartamento", direccion: "Carrera 101 # 151-33 Torre 2 Apto 504", area: "62,5", estrato: 4 });
  assert.equal(bien.ok, true);
  assert.equal(bien.p.area, 62.5);
  assert.doesNotMatch(bien.p.via, /504|Torre/i);
  assert.match(bien.p.via, /Carrera 101 # 151-33/);
  assert.equal(interno.leerPedido({ portal: "otro", operacion: "venta", tipo: "apartamento", direccion: "Calle 1 # 2-3", area: 60, estrato: 4 }).ok, false);
  assert.equal(interno.leerPedido({ portal: "fincaraiz", operacion: "venta", tipo: "apartamento", direccion: "Calle 1 # 2-3", area: 60, estrato: 9 }).ok, false);
});

test("servidor: solo deja avisos del portal cuyo enlace salió en la búsqueda", () => {
  const bloques = [
    { type: "server_tool_use", name: "web_search", input: { query: "apartamentos venta pinar de suba" } },
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://www.fincaraiz.com.co/apartamento-en-venta-en-pinar-de-suba-bogota/194681461", title: "Apartamento" }] },
    { type: "web_fetch_tool_result", content: { type: "web_fetch_result", url: "https://www.fincaraiz.com.co/venta/apartamentos/bogota/pinar-de-suba", content: { type: "document", source: { type: "text", media_type: "text/plain", data: "$ 300.000.000 [Apartamento](/apartamento-en-venta-en-pinar-de-suba-bogota/192643376) 54 m² ... [otro](/apartamento-en-arriendo-en-pinar-de-suba-bogota/111222333)" } } } },
    { type: "text", text: 'Aquí va: {"zona":"Pinar de Suba, Suba","barrios":["Pinar de Suba"],"comparables":[' },
    { type: "text", text: '{"titulo":"A","url":"https://www.fincaraiz.com.co/apartamento-en-venta-en-pinar-de-suba-bogota/194681461","precio":354000000,"area":62.96,"estrato":4,"barrio":"Pinar de Suba"},' +
      '{"titulo":"B","url":"https://www.fincaraiz.com.co/apartamento-en-venta-en-pinar-de-suba-bogota/192643376/","precio":"300.000.000","area":"54","estrato":null},' +
      '{"titulo":"Inventado","url":"https://www.fincaraiz.com.co/apartamento-en-venta-en-pinar-de-suba-bogota/999999999","precio":250000000,"area":55},' +
      '{"titulo":"Otro portal","url":"https://www.otro.com/apartamento-en-venta/194681461","precio":250000000,"area":55},' +
      '{"titulo":"Arriendo","url":"https://www.fincaraiz.com.co/apartamento-en-arriendo-en-pinar-de-suba-bogota/111222333","precio":250000000,"area":55},' +
      '{"titulo":"Sin precio","url":"https://www.fincaraiz.com.co/apartamento-en-venta-en-pinar-de-suba-bogota/194681461","precio":0,"area":55}]}' }
  ];
  const visto = interno.loQueSeVio(bloques), json = interno.leerJSON(bloques);
  assert.equal(json.comparables.length, 6);
  const p = { operacion: "venta", tipo: "apartamento", area: 60, estrato: 4 };
  const limpios = interno.depurar(json, interno.PORTALES.fincaraiz, p, visto);
  assert.deepEqual(limpios.map((x) => x.titulo), ["A", "B"]);
  assert.equal(limpios[1].precio, 300000000);
  assert.equal(limpios[1].area, 54);
  assert.equal(limpios[1].estrato, null);
  assert.equal(limpios[0].fuente, "fincaraiz");
});

test("servidor: lee cifras escritas a la colombiana", () => {
  assert.equal(interno.aNumero("$ 354.000.000"), 354000000);
  assert.equal(interno.aNumero("62,96 m2"), 62.96);
  assert.equal(interno.aNumero(1800000), 1800000);
});

test("servidor: si la respuesta quedó cortada, rescata los avisos completos", () => {
  const bloques = [
    { type: "web_search_tool_result", content: [{ url: "https://www.metrocuadrado.com/inmueble/venta-apartamento-bogota-pinar-de-suba/175-M5572459", title: "x" }] },
    { type: "text", text: '{"zona":"Pinar de Suba","barrios":["Pinar de Suba","Campanella"],"comparables":[{"titulo":"A","url":"https://www.metrocuadrado.com/inmueble/venta-apartamento-bogota-pinar-de-suba/175-M5572459","precio":300000000,"area":61,"estrato":3},{"titulo":"B","url":"https://www.metrocuadrado.com/inmueble/venta-apar' }
  ];
  const json = interno.leerJSON(bloques);
  assert.equal(json.rescatado, true);
  assert.equal(json.comparables.length, 1);
  assert.deepEqual(json.barrios, ["Pinar de Suba", "Campanella"]);
  assert.equal(interno.leerJSON([{ type: "text", text: "No pude buscar." }]), null);
});
