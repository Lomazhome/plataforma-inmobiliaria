// Aviso a Angélica cuando un lead que ya existía vuelve a escribir por un portal (Salomón, 23 dic 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { crearAvisoVolvio, mensajeDe } = require("../api/_lib/volvio-a-escribir.js");

const ANG = "49002dcd-76db-428e-b379-d510b522b984";
function escenario(contactos, lineas, extra){
  const notas = [], envios = [], avisos = (extra && extra.avisos) || [];
  const repo = {
    async volvieronEntre(desde, hasta){ return lineas.filter(l => l.created_at >= desde && l.created_at <= hasta); },
    async contactoPorId(id){ return contactos[id] || null; },
    async inmueble(id){ return { 36: { id: 36, titulo: "Apartamento en Lyon I" }, 40: { id: 40, titulo: "Apartamento en Mazurén" } }[id] || null; },
    async asesor(id){ return id === ANG ? { id: ANG, nombre_completo: "María Angélica", telefono: "3000000001" } : null; },
    async avisoDesde(cid, tipo, desde){ return avisos.some(a => a.contacto_id === cid && a.tipo === tipo && a.created_at >= desde); },
    async anotarContacto(id, texto, datos){ notas.push({ id, texto, datos }); avisos.push({ contacto_id: id, tipo: datos.aviso, created_at: "2026-12-23T13:10:00Z" }); }
  };
  const enviarWhatsapp = async (num, salidas) => { envios.push({ num, salidas }); return ["wamid.x"]; };
  return { repo, enviarWhatsapp, notas, envios };
}

test("Juan Camilo vuelve a escribir 4 días después: Angélica recibe el aviso y al cliente no se le escribe", async () => {
  const c = { id: "jc", nombre: "Juan Camilo", telefono: "+573001112233", etapa: "contactado", created_at: "2026-12-19T15:02:23Z", propiedad_id: "36", canal: "fincaraiz" };
  const l = { id: "a1", contacto_id: "jc", created_at: "2026-12-23T13:03:03Z", texto: "Volvió a escribir por Fincaraíz sobre Apartamento en Arriendo en Alameda, Bogotá: Estoy interesado", datos: { canal: "fincaraiz", propiedad_id: 36 } };
  const e = escenario({ jc: c }, [l]);
  const r = await crearAvisoVolvio({ repo: e.repo, enviarWhatsapp: e.enviarWhatsapp, ahora: () => new Date("2026-12-23T13:30:00Z") })({ puedeEnviar: true });
  assert.deepEqual(r, { volvieron: 1, avisados: 1 });
  assert.equal(e.envios.length, 1);
  assert.equal(e.envios[0].num.replace(/\D/g, "").slice(-10), "3000000001");
  const s = e.envios[0].salidas[0];
  assert.equal(s.nombre, "lead_lomi_asesor");
  assert.equal(s.boton, "jc");
  assert.deepEqual(s.parametros.slice(0, 3), ["Juan Camilo", "Apartamento en Lyon I", "volvió a escribir; ya nos había contactado el 19 dic por este mismo inmueble"]);
  assert.match(s.parametros[3], /^Escribió de nuevo por Finca Raíz hoy 23 dic a las 8:03 a\. m\.: «Estoy interesado»\. Lomi no le escribió porque ya estaba en Contactos\. Si lo quieres volver a contactar, escríbele tú\.$/);
  assert.equal(e.notas[0].datos.aviso, "volvio_a_escribir");
  assert.equal(e.notas[0].datos.de, "a1");
});

test("el correo doble del portal a los 9 segundos no es «volver»: no hay aviso", async () => {
  const c = { id: "os", nombre: "Oscar", telefono: "+573016577505", etapa: "contactado", created_at: "2026-12-23T13:02:08Z", propiedad_id: "40" };
  const l = { id: "a2", contacto_id: "os", created_at: "2026-12-23T13:02:17Z", texto: "Volvió a escribir por Fincaraíz sobre X: hola", datos: {} };
  const e = escenario({ os: c }, [l]);
  const r = await crearAvisoVolvio({ repo: e.repo, enviarWhatsapp: e.enviarWhatsapp, ahora: () => new Date("2026-12-23T13:30:00Z") })({ puedeEnviar: true });
  assert.equal(r.avisados, 0); assert.equal(e.envios.length, 0);
});

test("un solo aviso aunque el portal mande el correo dos veces, y nada para eliminados ni antes del 23 dic", async () => {
  const c = { id: "jc", nombre: "Juan", telefono: "+573001112233", etapa: "contactado", created_at: "2026-12-19T15:02:23Z", propiedad_id: "36" };
  const d = { id: "x", nombre: "Otra inmobiliaria", telefono: "+573009998877", etapa: "perdido", motivo_perdida: "Descartado: otra inmobiliaria", created_at: "2026-12-18T15:00:00Z" };
  const lineas = [
    { id: "a1", contacto_id: "jc", created_at: "2026-12-23T13:03:03Z", texto: "Volvió a escribir por Fincaraíz: hola", datos: {} },
    { id: "a2", contacto_id: "jc", created_at: "2026-12-23T13:03:12Z", texto: "Volvió a escribir por Fincaraíz: hola", datos: {} },
    { id: "a3", contacto_id: "x", created_at: "2026-12-23T13:04:00Z", texto: "Volvió a escribir por Fincaraíz (sigue eliminado, no vuelve a la bandeja)", datos: {} },
    { id: "a4", contacto_id: "x", created_at: "2026-12-23T13:05:00Z", texto: "Volvió a escribir por Fincaraíz: otra vez", datos: {} }
  ];
  const e = escenario({ jc: c, x: d }, lineas);
  const r = await crearAvisoVolvio({ repo: e.repo, enviarWhatsapp: e.enviarWhatsapp, ahora: () => new Date("2026-12-23T13:30:00Z") })({ puedeEnviar: true });
  assert.deepEqual(r, { volvieron: 1, avisados: 1 });
  const viejo = escenario({ jc: c }, [{ id: "a9", contacto_id: "jc", created_at: "2026-12-22T20:00:00Z", texto: "Volvió a escribir por Fincaraíz: hola", datos: {} }]);
  const r2 = await crearAvisoVolvio({ repo: viejo.repo, enviarWhatsapp: viejo.enviarWhatsapp, ahora: () => new Date("2026-12-22T21:00:00Z") })({ puedeEnviar: true });
  assert.equal(r2.avisados, 0);
});

test("lead nuevo de menos de 2 horas: lo atiende Lomi, no se avisa como «volvió»", async () => {
  const c = { id: "n", nombre: "Nuevo", telefono: "+573001112244", etapa: "nuevo", created_at: "2026-12-23T12:20:00Z" };
  const e = escenario({ n: c }, [{ id: "a5", contacto_id: "n", created_at: "2026-12-23T13:00:00Z", texto: "Volvió a escribir por Metrocuadrado: hola", datos: {} }]);
  const r = await crearAvisoVolvio({ repo: e.repo, enviarWhatsapp: e.enviarWhatsapp, ahora: () => new Date("2026-12-23T13:30:00Z") })({ puedeEnviar: true });
  assert.equal(r.avisados, 0);
});

test("si alguien del equipo ya le escribió después de que volvió, no se avisa", async () => {
  const c = { id: "jc", nombre: "Juan", telefono: "+573001112233", etapa: "contactado", created_at: "2026-12-19T15:02:23Z" };
  const e = escenario({ jc: c }, [{ id: "a1", contacto_id: "jc", created_at: "2026-12-23T13:03:03Z", texto: "Volvió a escribir por Fincaraíz: hola", datos: {} }]);
  e.repo.equipoActuoDesde = async () => true;
  const r = await crearAvisoVolvio({ repo: e.repo, enviarWhatsapp: e.enviarWhatsapp, ahora: () => new Date("2026-12-23T13:30:00Z") })({ puedeEnviar: true });
  assert.equal(r.avisados, 0); assert.equal(e.envios.length, 0);
});

test("saca el mensaje del cliente de la línea del historial", () => {
  assert.equal(mensajeDe("Volvió a escribir por Fincaraíz sobre Apto en Alameda, Bogotá: Estoy interesado"), "Estoy interesado");
  assert.equal(mensajeDe("Volvió a escribir por Fincaraíz sobre Apto"), "");
});
