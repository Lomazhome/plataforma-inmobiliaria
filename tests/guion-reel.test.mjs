// Guion de Reel en la ficha de cada inmueble (lomaz-guion-reel.js + propiedad.html).
// No llama a Claude ni a Supabase: revisa el pedido que se arma, el guion de respaldo y la ficha.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const GR = require("../lomaz-guion-reel.js");
const { interno } = require("../api/agente-marketing.js");

const apto = { id: 41, titulo: "Apartamento con balcón en Cedritos", tipo_propiedad: "Apartamento", tipo_negocio: "arriendo", barrio: "Cedritos", ciudad: "Bogotá", precio: 3200000, m2_construccion: 78, habitaciones: 3, banos: 2, garajes: 1, estrato: "4", amenidades: ["Gimnasio", "Salón comunal"], acepta_mascotas: true, descripcion: "Muy iluminado." };
const lote = { id: 7, tipo_propiedad: "Lote", tipo_operacion: "venta", ciudad: "Barranquilla", m2_terreno: 1500 };

test("los datos del inmueble salen completos y con canon si es arriendo", () => {
  const t = GR.textoPropiedad(apto);
  for (const dato of ["Apartamento en arriendo", "Cedritos, Bogotá", "Canon mensual: $3.200.000", "Área construida: 78 m²", "Habitaciones: 3", "Baños: 2", "Garajes: 1", "Estrato: 4", "acepta mascotas", "Gimnasio, Salón comunal", "Muy iluminado."]) assert.ok(t.includes(dato), dato);
  assert.ok(GR.textoPropiedad(lote).includes("Precio") === false, "sin precio no se escribe precio");
  assert.ok(!/undefined|NaN|null/.test(GR.textoPropiedad(lote)));
});

test("el pedido es un Reel de inmueble que el agente de marketing acepta", () => {
  const c = GR.pedido(apto);
  assert.equal(c.modo, "pieza");
  assert.equal(c.fuente.tipo, "propiedad");
  assert.equal(c.pieza.formato, "reel");
  assert.deepEqual(c.pieza.redes, ["instagram", "tiktok"]);
  const encargo = interno.encargoDePieza(c, "reel", c.pieza.redes);
  assert.ok(encargo.includes("CÓMO ES EL REEL DE UN INMUEBLE"));
  assert.ok(encargo.includes("Canon mensual: $3.200.000"));
  assert.ok(encargo.includes("Agenda tu visita por WhatsApp"));
  assert.ok(interno.esquemaDePieza("reel", c.pieza.redes));
});

test("el guion de respaldo usa solo los datos de la ficha, un plano por párrafo", () => {
  for (const p of [apto, lote, { id: 1 }]) {
    const s = GR.guionRespaldo(p);
    const b = Object.fromEntries(s.flatMap((x) => x.bloques).map((x) => [x.id, x.texto]));
    const parrafos = b.guion.split(/\n\s*\n/);
    assert.ok(parrafos.length >= 3 && parrafos.length <= 6, "entre 3 y 6 párrafos");
    assert.equal((b.planos.match(/^PLANO \d+/gm) || []).length, parrafos.length);
    assert.ok(parrafos.at(-1).includes("300 330 0343"));
    const todo = JSON.stringify(s);
    assert.ok(!/undefined|NaN|null/.test(todo), "sin huecos");
  }
  const g = GR.guionRespaldo(apto)[0].bloques[0].texto;
  assert.equal(g, "Apartamento en arriendo en Cedritos, 78 m², por $3.200.000 al mes.");
  assert.ok(!JSON.stringify(GR.guionRespaldo(lote)).includes("$"), "sin precio no hay cifras de plata");
  assert.ok(JSON.stringify(GR.guionRespaldo(lote)).includes("negocio"), "un lote se ofrece para negocio");
});

test("{{ENLACE}} se cambia por la ficha pública y se puede copiar todo", () => {
  const s = GR.conEnlace([{ titulo: "Para publicar", bloques: [{ id: "instagram", etiqueta: "Instagram", texto: "Mira {{ENLACE}}" }] }], apto);
  assert.equal(s[0].bloques[0].texto, "Mira https://www.lomazhome.com/propiedad-publica.html?id=41");
  assert.ok(GR.textoPlano(s, "Reel").startsWith("Reel\n\n== Para publicar =="));
});

test("la ficha carga el guion y solo lo muestra al equipo con sesión", () => {
  const h = leer("propiedad.html");
  assert.ok(h.includes('<script src="lomaz-guion-reel.js"></script>'));
  assert.ok(h.includes("if(!__visitante && window.LomazGuionReel)"));
  assert.ok(h.includes("/api/agente-marketing"));
});
