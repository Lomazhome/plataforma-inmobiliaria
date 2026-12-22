// ¿Le llegó el WhatsApp del lead al asesor y a Angélica? Todo con dependencias falsas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { crearRegistroEntregas, envio, lineaEntrega } = require("../api/_lib/entregas-avisos.js");
const { crearAvisoLomi, ANGELICA_ID } = require("../api/_lib/aviso-lomi.js");
const whatsapp = require("../api/_lib/canales/whatsapp.js");

function repoConAviso(fila, choques){
  choques = choques || 0;
  return {
    fila,
    async avisoPorWamid(w){ return fila.datos.envios.some(x => x.wamid === w) ? JSON.parse(JSON.stringify(fila)) : null; },
    async cambiarAviso(id, antes, cambios){
      if(choques > 0){ choques--; return false; }
      assert.deepEqual(antes, fila.datos);
      Object.assign(fila, cambios);
      return true;
    }
  };
}

test("el aviso guarda a quién salió cada WhatsApp y con qué id de Meta", async () => {
  const notas = [];
  const perfiles = {
    [ANGELICA_ID]: { id: ANGELICA_ID, nombre_completo: "Maria Angelica", telefono: "3001112233" },
    "ase-1": { id: "ase-1", nombre_completo: "Salomón Mazabell", telefono: "3224141474" }
  };
  const repo = { async inmueble(){ return { id: 7, titulo: "Lyon I", asesor_id: "ase-1" }; }, async asesor(id){ return perfiles[id]; }, async anotarContacto(id, t, d){ notas.push(d); } };
  let n = 0;
  const avisar = crearAvisoLomi({ repo, enviarWhatsapp: async () => ["wamid." + (++n)], enviarCorreo: async () => {} });
  await avisar({ canal: "whatsapp", id_externo: "573001234567", contacto_id: "c-1", propiedad_actual_id: 7, motivo_humano: "visita", datos: {} });
  const envios = notas[0].envios.slice().sort((a, b) => a.para.localeCompare(b.para));
  assert.deepEqual(envios.map(x => [x.para, x.nombre, x.estado]), [["angelica", "Angélica", "enviado"], ["asesor", "Salomón", "enviado"]]);
  assert.ok(envios.every(x => /^wamid\.\d$/.test(x.wamid)));
});

test("Meta dice entregado y leído: queda escrito en el mismo aviso, sin retroceder", async () => {
  const fila = { id: "a-1", texto: "Lomi pasó el lead a Salomón.", datos: { aviso: "lomi", envios: [envio("asesor", "Salomón", ["w1"]), envio("angelica", "Angélica", ["w2"])] } };
  const repo = repoConAviso(fila);
  const registrar = crearRegistroEntregas({ repo });
  await registrar([{ idMensaje: "w1", estado: "leido" }, { idMensaje: "w2", estado: "entregado" }, { idMensaje: "w1", estado: "entregado" }, { idMensaje: "otro", estado: "leido" }]);
  assert.equal(fila.datos.envios[0].estado, "leido");
  assert.equal(fila.datos.envios[1].estado, "entregado");
  assert.equal(fila.texto, "Lomi pasó el lead a Salomón. Entrega: Salomón, leído; Angélica, entregado.");
  assert.equal(fila.datos.texto_base, "Lomi pasó el lead a Salomón.");
});

test("si no le llegó al asesor, queda escrito con el código de Meta; y reintenta si otro aviso cambió la fila", async () => {
  const fila = { id: "a-1", texto: "Base.", datos: { envios: [envio("asesor", "Francy", "w9")] } };
  const registrar = crearRegistroEntregas({ repo: repoConAviso(fila, 1) });
  assert.equal(await registrar([{ idMensaje: "w9", estado: "no_llego", codigo: 131026 }]), 1);
  assert.equal(fila.datos.envios[0].codigo, 131026);
  assert.match(fila.texto, /Francy, no le llegó/);
});

test("lee de Meta los estados entregado, leído y fallido (no los «enviado»)", () => {
  const cuerpo = { object: "whatsapp_business_account", entry: [{ changes: [{ value: { statuses: [
    { id: "a", status: "sent" }, { id: "b", status: "delivered" }, { id: "c", status: "read" }, { id: "d", status: "failed", errors: [{ code: 131026 }] }
  ] } }] }] };
  assert.deepEqual(whatsapp.leerEstados(cuerpo), [
    { idMensaje: "b", estado: "entregado", codigo: null }, { idMensaje: "c", estado: "leido", codigo: null }, { idMensaje: "d", estado: "no_llego", codigo: 131026 }
  ]);
  assert.equal(lineaEntrega([{ nombre: "X", estado: "enviado" }]), "");
});
