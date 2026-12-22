// Segundo mensaje de Lomi a las 2 horas y marca «Sin respuesta» a las 24 horas siguientes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { crearSegundoMensaje, textoSegundo, PLANTILLA_SEGUNDO } = require("../api/_lib/segundo-mensaje.js");

const AHORA = new Date("2026-12-22T19:30:00Z"); // 2:30 p. m. en Bogotá
function mundo(extra){
  const st = Object.assign({
    avisos: { primer_mensaje: [{ contacto_id: "c1", created_at: "2026-12-22T17:20:00Z" }], segundo_mensaje: [] },
    ya: {}, escribio: {}, equipo: {}, notas: [], mensajes: [], enviados: [],
    contactos: { c1: { id: "c1", nombre: "karen lópez", telefono: "3001234567", tipo: "inquilino", etapa: "contactado", propiedad_id: "40" } }
  }, extra || {});
  const repo = {
    async avisosEntre(tipo){ return st.avisos[tipo] || []; },
    async avisoYaEnviado(id, tipo){ return !!(st.ya[id] && st.ya[id].includes(tipo)); },
    async contactoPorId(id){ return st.contactos[id] || null; },
    async inmueble(){ return { id: 40, tipo_propiedad: "Apartamento", barrio: "Mazurén" }; },
    async clienteEscribioDesde(id){ return !!st.escribio[id]; },
    async equipoActuoDesde(id){ return !!st.equipo[id]; },
    async conversacionDeContacto(){ return { id: "v1" }; },
    async guardarMensaje(m){ st.mensajes.push(m); },
    async anotarContacto(id, texto, datos){ st.notas.push({ id, texto, datos }); }
  };
  const correr = crearSegundoMensaje({ repo, ahora: () => AHORA, enviarWhatsapp: async (a, s) => { if(st.roto) throw new Error("WhatsApp 404: (#132001) Template name does not exist"); st.enviados.push({ a, s }); return ["wamid.2"]; } });
  return { st, correr };
}

test("a las 2 horas sin respuesta, Lomi le vuelve a escribir una vez con la plantilla aprobada", async () => {
  const m = mundo(); const r = await m.correr({ puedeEnviar: true });
  assert.equal(r.segundos, 1);
  assert.equal(m.st.enviados[0].a, "573001234567");
  assert.deepEqual(m.st.enviados[0].s[0], { tipo: "plantilla", nombre: PLANTILLA_SEGUNDO, idioma: "es", parametros: ["Karen", "el apartamento en Mazurén"] });
  assert.equal(m.st.notas[0].datos.aviso, "segundo_mensaje");
  assert.equal(m.st.notas[0].datos.wamid, "wamid.2");
  assert.equal(m.st.mensajes[0].herramienta_usada, "auto:segundo_mensaje");
  assert.equal(textoSegundo("Karen", "el apartamento en Mazurén"), "Hola Karen, te escribo de nuevo de LoMaz Home por el apartamento en Mazurén. ¿Alcanzaste a ver la información? Si te interesa, cuéntame si te queda mejor la visita entre semana o el fin de semana.");
});

test("no le vuelve a escribir si ya contestó, si el equipo ya lo atendió, si ya se le escribió dos veces o si Meta no ha aprobado", async () => {
  for(const extra of [{ escribio: { c1: true } }, { equipo: { c1: true } }, { ya: { c1: ["segundo_mensaje"] } }]){
    const m = mundo(extra); await m.correr({ puedeEnviar: true }); assert.equal(m.st.enviados.length, 0);
  }
  const m = mundo(); await m.correr({ puedeEnviar: false }); assert.equal(m.st.enviados.length, 0);
  const roto = mundo({ roto: true }); const r = await roto.correr({ puedeEnviar: true });
  assert.equal(r.segundos, 0); assert.equal(roto.st.notas.length, 0);
});

test("24 horas después del segundo mensaje sin respuesta: queda «Sin respuesta» una sola vez", async () => {
  const m = mundo({ avisos: { primer_mensaje: [], segundo_mensaje: [{ contacto_id: "c1", created_at: "2026-12-21T17:20:00Z" }] } });
  const r = await m.correr({ puedeEnviar: false });
  assert.equal(r.sin_respuesta, 1);
  assert.equal(m.st.notas[0].datos.aviso, "sin_respuesta");
  const ya = mundo({ avisos: { segundo_mensaje: [{ contacto_id: "c1", created_at: "x" }] }, ya: { c1: ["sin_respuesta"] } });
  assert.equal((await ya.correr({})).sin_respuesta, 0);
});
