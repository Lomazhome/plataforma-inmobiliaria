import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const PF = require('../lomaz-precio-ficha.js');
const ACM = require('../lomaz-acm-motor.js');

const apto = { id: 38, tipo_propiedad: 'apartamento', tipo_operacion: 'venta', barrio: 'Suba', direccion: 'Calle 145 # 91-19', area_privada: '68', estrato: 3, precio: '345000000.00' };

test('sujetoDe arma el inmueble con los datos de la ficha', () => {
  const r = PF.sujetoDe(apto);
  assert.equal(r.ok, true);
  assert.deepEqual(r.su, { operacion: 'venta', tipo: 'apartamento', direccion: 'Calle 145 # 91-19', barrio: 'Suba', area: 68, estrato: 3 });
  assert.equal(PF.sujetoDe({ ...apto, tipo_operacion: '', tipo_negocio: 'Arriendo' }).su.operacion, 'arriendo');
  assert.equal(PF.sujetoDe({ ...apto, tipo_propiedad: 'Apartaestudio' }).su.tipo, 'apartaestudio');
});

test('sujetoDe explica qué falta o qué tipo no sirve', () => {
  for (const t of ['lote', 'bodega']) { const r = PF.sujetoDe({ ...apto, tipo_propiedad: t }); assert.equal(r.ok, false); assert.match(r.motivo, /apartamentos, casas y apartaestudios/); }
  assert.match(PF.sujetoDe({ ...apto, area_privada: null, m2_construccion: null }).motivo, /área/);
  assert.match(PF.sujetoDe({ ...apto, estrato: null }).motivo, /estrato/);
  assert.match(PF.sujetoDe({ ...apto, direccion: '', barrio: '' }).motivo, /dirección o el barrio/);
  assert.match(PF.sujetoDe({ ...apto, precio: '0' }).motivo, /precio/);
});

test('pedidoPortal coincide con lo que acepta api/acm-comparables', () => {
  const su = PF.sujetoDe(apto).su;
  assert.deepEqual(PF.pedidoPortal('fincaraiz', su), { portal: 'fincaraiz', operacion: 'venta', tipo: 'apartamento', direccion: 'Calle 145 # 91-19', barrio: 'Suba', area: 68, estrato: 3 });
});

test('inventario saca el propio inmueble y los de otra zona', () => {
  const su = PF.sujetoDe(apto).su;
  const filas = [
    { id: 38, barrio: 'Suba', precio: '345000000', area_privada: 68, estrato: 3 },
    { id: 12, barrio: 'Suba', precio: '330000000', area_privada: 65, estrato: 3 },
    { id: 13, barrio: 'Chapinero', precio: '500000000', area_privada: 70, estrato: 4 },
    { id: 14, barrio: 'Suba', precio: '0', area_privada: 70, estrato: 3 }
  ];
  const r = PF.inventario(filas, su, '38', ['Suba'], ACM.mismoBarrio);
  assert.deepEqual(r.map(c => c.url), ['propiedad-publica.html?id=12']);
  assert.equal(r[0].fuente, 'lomaz');
});

function comps(precios, area = 68) { return precios.map((p, i) => ({ id: 'c' + i, fuente: 'fincaraiz', precio: p, area, estrato: 3, incluido: true })); }

test('veredicto: por encima, en línea, por debajo y sin muestra', () => {
  const su = PF.sujetoDe(apto).su;
  const E = ACM.evaluar(su, comps([340e6, 345e6, 350e6, 355e6, 348e6]), {});
  assert.equal(E.ok, true);
  assert.equal(PF.veredicto(E, E.vmax * 1.2, su).estado, 'alto');
  assert.equal(PF.veredicto(E, E.vmin * 0.8, su).estado, 'bajo');
  const l = PF.veredicto(E, E.vcom, su);
  assert.equal(l.estado, 'linea');
  assert.match(l.titulo, /en línea/);
  assert.ok(l.m2Propio > 0 && l.m2Mercado > 0);
  const s = PF.veredicto(ACM.evaluar(su, comps([340e6]), {}), 345e6, su);
  assert.equal(s.estado, 'sin_muestra');
  for (const v of [PF.veredicto(E, E.vmax * 1.2, su), l, s]) assert.doesNotMatch(v.texto, /undefined|NaN|null/);
  const arr = { ...su, operacion: 'arriendo' };
  assert.match(PF.veredicto(ACM.evaluar(arr, comps([2.9e6, 3e6, 3.1e6]), {}), 9e6, arr).titulo, /canon/);
});

test('borradorACM deja el análisis en el formato del ACM rápido', () => {
  const su = PF.sujetoDe(apto).su;
  const b = PF.borradorACM(su, [{ id: 'c1', precio: 1, r: { x: 1 } }], { fincaraiz: { estado: 'ok', n: 1 } }, ['Suba'], 'Suba', '2026-12-17T00:00:00Z');
  assert.equal(b.clave, 'lomaz_acm_rapido_v1');
  assert.equal(b.valor.comps[0].r, undefined);
  assert.ok(readFileSync(new URL('../acm.html', import.meta.url), 'utf8').includes("'" + b.clave + "'"));
});

test('propiedad.html carga el análisis solo para el equipo', () => {
  const h = readFileSync(new URL('../propiedad.html', import.meta.url), 'utf8');
  assert.ok(h.includes('<script src="lomaz-acm-motor.js"></script>'));
  assert.ok(h.includes('<script src="lomaz-precio-ficha.js"></script>'));
  assert.ok(h.includes('if(!__visitante && window.LomazPrecioFicha && window.LomazACM)'));
});
