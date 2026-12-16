// Análisis semanal del chat ARIA (fase 6 de Lomi 2.0): supabase/functions/analisis-aria/analizar.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { analizarConversacion, analizarSemana, pasoDe, intencionDe, htmlSemana, asunto } from "../supabase/functions/analisis-aria/analizar.js";

const c = (texto) => ({ de: "cliente", texto });
const r = (texto) => ({ de: "aria", texto });
const AUT = "Para que un asesor te contacte necesito tu autorización: ¿autorizas a LoMaz Home a guardar y usar tu nombre, correo, WhatsApp y esta conversación…? Responde sí o no.";

test("reconoce en qué pregunta de ARIA se quedó la persona", () => {
  assert.equal(pasoDe("Gracias [nombre]. ¿Cuál es tu correo electrónico?"), "correo");
  assert.equal(pasoDe("¿Cuál es tu número de WhatsApp (10 dígitos)?"), "whatsapp");
  assert.equal(pasoDe(AUT), "autorizacion");
  assert.equal(pasoDe("Te ofrecemos el Diagnóstico LO MÁS, sin costo…¿qué te queda mejor?"), "visita");
  assert.equal(pasoDe("¡Listo Ana! Un asesor te contactará al [teléfono] muy pronto. Si quieres escribir ya, contáctanos por WhatsApp"), "datos");
  assert.equal(pasoDe("Entendido, no guardo tus datos. Si cambias de opinión, escríbeme."), "no_autorizo");
});

test("separa al dueño que arrienda del que busca arriendo", () => {
  assert.equal(intencionDe("Tengo un apartamento en Suba para arrendar"), "arrendar_mio");
  assert.equal(intencionDe("Busco arriendo en Cedritos"), "busca_arriendo");
  assert.equal(intencionDe("Quiero vender mi casa"), "vender");
  assert.equal(intencionDe("quiero comprar apartamento"), "comprar");
});

test("una conversación: resultado, preguntas y lo que ARIA no entendió", () => {
  const x = analizarConversacion({ origen: "/vender.html?v=1", messages: [
    r("Hola, soy ARIA."), c("asdf qwer"), r("Cuéntame: ¿quieres comprar, vender o arrendar? También puedo ayudarte…"),
    c("¿Cuánto cobran de comisión?"), r("Los gastos de notaría…"), c("Quiero vender"), r("¡Perfecto! … ¿Cuál es tu nombre?"),
  ] });
  assert.equal(x.pagina, "vender.html");
  assert.equal(x.resultado, "se_fue");
  assert.equal(x.paso, "nombre");
  assert.deepEqual(x.noEntendio, ["asdf qwer"]);
  assert.equal(x.preguntas.length, 1);
  assert.equal(x.preguntas[0].tema, "costos");
});

test("la semana: cuenta datos, no autorizó, dónde se van y arma consejos", () => {
  const filas = [
    { origen: "/", messages: [c("Quiero vender"), r("¿Cuál es tu nombre?"), c("[nombre]"), r(AUT), c("sí"), r("¡Listo [nombre]! Un asesor te contactará al [teléfono] muy pronto.")] },
    { origen: "/", messages: [c("Quiero comprar"), r("¡Perfecto! ¿Cuál es tu nombre?")] },
    { origen: "/vender.html", messages: [c("Vendo casa"), r("¡Perfecto! ¿Cuál es tu nombre?")] },
    { origen: "/vender.html", messages: [c("Tengo un apto para arrendar"), r(AUT), c("no"), r("Entendido, no guardo tus datos.")] },
    { origen: "/", messages: [r("Hola, soy ARIA.")] },
  ];
  const a = analizarSemana(filas, { desde: "2026-12-07", hasta: "2026-12-13", leadsCrm: 1 });
  assert.equal(a.conversaciones, 4);
  assert.equal(a.sinEscribir, 1);
  assert.equal(a.datos, 1);
  assert.equal(a.noAutorizo, 1);
  assert.equal(a.seFueron, 2);
  assert.deepEqual(a.abandono[0], { paso: "nombre", nombre: "Cuando ARIA pidió el nombre", n: 2 });
  assert.match(a.consejos[0], /pide el nombre/);
  const html = htmlSemana(a);
  assert.match(html, /del 7 de diciembre al 13 de diciembre/);
  assert.match(html, /<b>4<\/b> conversaciones/);
  assert.equal(asunto(a), "ARIA esta semana: 4 conversaciones, 1 con datos");
});

test("el correo no muestra texto sin escapar", () => {
  const a = analizarSemana([{ origen: "/<x>", messages: [c("¿<script>?"), r("Cuéntame: ¿quieres comprar, vender o arrendar?")] }], { desde: "2026-12-07", hasta: "2026-12-13" });
  assert.doesNotMatch(htmlSemana(a), /<script>/);
});
