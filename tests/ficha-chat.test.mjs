import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { interno } = require("../api/ficha-desde-chat.js");

test("ficha desde el chat: deja los datos limpios y seguros", () => {
  const f = interno.depurar({ nombre: "  Laura   Gómez ", telefono: "+57 300 123 4567", email: "LAURA@Correo.co", tipo: "inquilino", negocio: "arriendo",
    valor: 2500000, habitaciones: 3, fuente: "marketplace", es_otra_inmobiliaria: false, resumen: "Busca apto", siguiente_paso: "Enviar video" });
  assert.equal(f.nombre, "Laura Gómez");
  assert.equal(f.telefono, "+573001234567");
  assert.equal(f.email, "laura@correo.co");
  assert.equal(f.tipo, "inquilino");
  assert.equal(f.valor, 2500000);
  assert.equal(f.habitaciones, 3);
});

test("ficha desde el chat: descarta valores raros", () => {
  const f = interno.depurar({ tipo: "jefe", negocio: "regalo", email: "no-es-correo", telefono: "12", valor: 50, habitaciones: 99, fuente: "x", es_otra_inmobiliaria: "sí" });
  assert.equal(f.tipo, "otro");
  assert.equal(f.negocio, "");
  assert.equal(f.email, "");
  assert.equal(f.telefono, "");
  assert.equal(f.valor, 0);
  assert.equal(f.habitaciones, 0);
  assert.equal(f.fuente, "");
  assert.equal(f.es_otra_inmobiliaria, false);
});

test("ficha desde el chat: lee la herramienta de la respuesta de Claude", () => {
  const r = { content: [{ type: "text", text: "hola" }, { type: "tool_use", name: "ficha_contacto", input: { nombre: "Ana", tipo: "comprador", resumen: "r", siguiente_paso: "s", es_otra_inmobiliaria: true } }] };
  const f = interno.leerFicha(r);
  assert.equal(f.nombre, "Ana");
  assert.equal(f.es_otra_inmobiliaria, true);
  assert.equal(interno.leerFicha({ content: [] }), null);
});
