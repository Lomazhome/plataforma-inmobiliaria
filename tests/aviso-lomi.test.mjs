import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { crearAvisoLomi, ANGELICA_ID } = require("../api/_lib/aviso-lomi.js");

function repoFalso(perfiles, inmueble){
  const notas = [];
  return {
    notas,
    async inmueble(){ return inmueble || null; },
    async asesor(id){ return perfiles[id] || null; },
    async anotarContacto(id, texto, datos){ notas.push({ id, texto, datos }); }
  };
}
const perfiles = {
  [ANGELICA_ID]: { id: ANGELICA_ID, nombre_completo: "Maria Angelica Vargas", telefono: "3001112233" },
  "ase-1": { id: "ase-1", nombre_completo: "Francy Lomelin", telefono: "3104445566" }
};
const conv = { canal: "whatsapp", id_externo: "573209998877", contacto_id: "c-1", propiedad_actual_id: 7, motivo_humano: "visita", datos: { nombre: "Laura", resumen_humano: "Quiere ver el apto el sábado." } };

test("avisa al asesor del inmueble (WhatsApp y correo) y a Angélica", async () => {
  const wa = [], correos = [];
  const repo = repoFalso(perfiles, { id: 7, titulo: "Apto Mazurén", asesor_id: "ase-1" });
  const avisar = crearAvisoLomi({ repo, enviarWhatsapp: async (n, s) => { wa.push({ n, s }); }, enviarCorreo: async (c, p) => { correos.push([c, p]); } });
  const r = await avisar(conv);
  assert.equal(r.asesorId, "ase-1");
  assert.deepEqual(wa.map(x => x.n).sort(), ["573001112233", "573104445566"]);
  const alAsesor = wa.find(x => x.n === "573104445566").s[0];
  assert.equal(alAsesor.nombre, "lead_lomi_asesor");
  assert.deepEqual(alAsesor.parametros, ["Laura", "Apto Mazurén", "quiere agendar una visita", "Quiere ver el apto el sábado.", "+573209998877"]);
  assert.equal(wa.find(x => x.n === "573001112233").s[0].parametros[3], "Francy");
  assert.deepEqual(correos, [["c-1", 7]]);
  assert.match(repo.notas[0].texto, /Lomi pasó el lead a Francy/);
});

test("un propietario va a Angélica y ella recibe un solo aviso", async () => {
  const wa = [];
  const repo = repoFalso(perfiles, null);
  const avisar = crearAvisoLomi({ repo, enviarWhatsapp: async (n, s) => { wa.push({ n, s }); }, enviarCorreo: async () => {} });
  const r = await avisar(Object.assign({}, conv, { propiedad_actual_id: null, motivo_humano: "propietario" }));
  assert.equal(r.asesorId, ANGELICA_ID);
  assert.equal(wa.length, 1);
  assert.equal(wa[0].s[0].nombre, "lead_lomi_asesor");
});

test("si las plantillas aún no están aprobadas, el fallo no rompe nada y queda anotado", async () => {
  const repo = repoFalso(perfiles, { id: 7, titulo: "Apto", asesor_id: "ase-1" });
  const avisar = crearAvisoLomi({ repo, enviarWhatsapp: async () => { throw new Error("plantilla no existe"); }, enviarCorreo: async () => {} });
  const r = await avisar(conv);
  assert.deepEqual(r.canales, ["correo a Francy"]);
  assert.equal(repo.notas[0].datos.aviso, "lomi");
});
