// Pruebas del mensaje del asesor que sigue el hilo de Lomi (api/_lib/mensaje-asesor.js). Sin red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { crearMensajeAsesor, nombreCorto } = require("../api/_lib/mensaje-asesor.js");

const CID = "11111111-2222-4333-8444-555555555555";
function repo(op){
  op = op || {};
  return {
    async asesor(id){ return id === "u1" ? { id: "u1", nombre_completo: "Salomón Mazabell Torres Barrera" } : null; },
    async contactoPorId(){ return { id: CID, nombre: "Angela Cubides Torres", propiedad_id: "36" }; },
    async conversacionDeContacto(){ return op.sinConv ? null : { id: "cv", propiedad_actual_id: 36, datos: { resumen_humano: "Quiere ver el apartamento el sábado 26 de diciembre." } }; },
    async historial(){ return [{ direccion: "entrada", contenido: "Se podría ir a ver el día sábado 26 de diciembre" }, { direccion: "salida", contenido: "Dejé tu solicitud de visita." }]; },
    async inmueble(){ return { id: 36, titulo: "Apto Lyon I", barrio: "Ciudad La Salle", precio: 1850000 }; }
  };
}

test("nombre corto del asesor", () => { assert.equal(nombreCorto("Salomón Mazabell Torres Barrera"), "Salomón Mazabell"); });

test("le pasa a Claude el asesor, el resumen y la conversación, y devuelve su texto", async () => {
  let pedido = null;
  const claude = async (p) => { pedido = p; return { content: [{ type: "text", text: "Hola Angela, soy Salomón Mazabell, asesor de LoMaz Home. Lomi me pasó tu solicitud para el sábado 26. ¿Qué hora te queda mejor?" }] }; };
  const r = await crearMensajeAsesor({ repo: repo(), claude })("u1", CID);
  assert.equal(r.ok, true);
  assert.equal(r.hilo, true);
  assert.match(r.texto, /soy Salomón Mazabell/);
  assert.match(pedido.messages[0].content, /Nombre del asesor: Salomón Mazabell/);
  assert.match(pedido.messages[0].content, /Cliente: Se podría ir a ver el día sábado 26/);
  assert.match(pedido.system, /Nunca des torre ni número de apartamento/);
});

test("sin conversación con Lomi o si Claude falla, sale un saludo sencillo con el nombre del asesor", async () => {
  let r = await crearMensajeAsesor({ repo: repo({ sinConv: true }), claude: async () => { throw new Error("no"); } })("u1", CID);
  assert.equal(r.hilo, false);
  assert.match(r.texto, /^Hola Angela, soy Salomón Mazabell, asesor de LoMaz Home\. Te escribo por el inmueble en Ciudad La Salle\./);
  r = await crearMensajeAsesor({ repo: repo(), claude: async () => { throw new Error("no"); } })("u1", CID);
  assert.equal(r.hilo, false);
  r = await crearMensajeAsesor({ repo: repo(), claude: null })("otro", CID);
  assert.equal(r.ok, false);
});
