// Embudo por fuente (fase 5 de Lomi 2.0): lomaz-embudo.js, que usa la pestaña «Números».

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { embudoPorFuente } = require("../lomaz-embudo.js");
const nombres = { fuentes: { web: "Página web", homepage: "Página web", instagram: "Instagram", referido: "Referido", whatsapp: "WhatsApp" }, canales: { chat_aria: "chat ARIA de la web", formulario_portada: "formulario de la portada", chat_lomi: "chat con Lomi" } };

test("cuenta por fuente hasta dónde llegó cada contacto, incluso los perdidos y los que tienen cita", () => {
  const C = [
    { id: "a", fuente: "instagram", etapa: "cerrado", precio_final: 400000000 },
    { id: "b", fuente: "instagram", etapa: "perdido" },
    { id: "c", fuente: "instagram", etapa: "nuevo" },
    { id: "d", fuente: "web", canal: "chat_aria", etapa: "contactado" },
    { id: "e", fuente: "homepage", canal: "formulario_portada", etapa: "nuevo" },
    { id: "f", fuente: "referido", etapa: "oferta" }
  ];
  const act = [
    { contacto_id: "b", datos: { de: "oferta", a: "perdido" } },
    { contacto_id: "a", datos: { de: "oferta", a: "cerrado" } }
  ];
  const citas = [{ contacto_id: "d" }];
  const f = Object.fromEntries(embudoPorFuente(C, act, citas, nombres).map(x => [x.fuente, x]));
  assert.deepEqual(f["Instagram"], { fuente: "Instagram", contactos: 3, cita: 2, oferta: 2, cierres: 1, valor: 400000000, perdidos: 1 });
  assert.equal(f["Web · chat ARIA de la web"].cita, 1);
  assert.equal(f["Web · formulario de la portada"].contactos, 1);
  assert.equal(f["Referido"].oferta, 1);
});

test("primero las fuentes que cierran", () => {
  const filas = embudoPorFuente([
    { id: "1", fuente: "web", etapa: "nuevo" }, { id: "2", fuente: "web", etapa: "nuevo" },
    { id: "3", fuente: "referido", etapa: "cerrado", precio_final: 1 }
  ], [], [], nombres);
  assert.equal(filas[0].fuente, "Referido");
});

test("WhatsApp por Lomi va aparte y la pestaña Números carga el embudo", () => {
  assert.equal(embudoPorFuente([{ id: "x", fuente: "whatsapp", canal: "chat_lomi", etapa: "nuevo" }], [], [], nombres)[0].fuente, "WhatsApp · Lomi");
  const html = leer("contactos.html");
  assert.match(html, /<script src="lomaz-embudo\.js"><\/script>/);
  assert.match(html, /Embudo <em>por fuente<\/em>/);
});
