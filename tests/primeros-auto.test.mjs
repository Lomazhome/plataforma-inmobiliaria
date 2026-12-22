// Pruebas del primer mensaje automático a los leads nuevos (api/_lib/primeros-auto.js), del aviso
// a Angélica cuando no hay WhatsApp y de los avisos de entrega fallida de Meta. No llaman a la red.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearPrimerosAuto, ventana, horaBogota } = require("../api/_lib/primeros-auto.js");
const whatsapp = require("../api/_lib/canales/whatsapp.js");

const DIA = new Date("2026-12-22T15:00:00Z"); // 10:00 a. m. en Bogotá

function lead(id, op){ return Object.assign({ id: id, nombre: "Ana Ruiz", telefono: "3201234567", email: "ana@correo.co", tipo: "inquilino", etapa: "nuevo", propiedad_id: "7", canal: "metrocuadrado", fuente: "portal", mensaje: "Me interesa", notas: "Aviso de Metrocuadrado: Apto Mazurén" }, op || {}); }

function armar(op){
  op = op || {};
  const st = { leads: op.leads || [lead("c1")], avisos: [], etapas: {}, seguimientos: {}, enviados: [], pedidosLeads: [] };
  st.leads.forEach((c) => { st.etapas[c.id] = c.etapa; });
  const repo = {
    async config(){ return { activo_whatsapp: op.apagado ? false : true }; },
    async leadsParaPrimerMensaje(desde, hasta){ st.pedidosLeads.push({ desde, hasta }); return st.leads; },
    async avisoYaEnviado(id, tipo){ return st.avisos.some((a) => a.id === id && a.datos.aviso === tipo); },
    async anotarContacto(id, texto, datos){ st.avisos.push({ id, texto, datos }); },
    async tomarLeadNuevo(id){ if(st.etapas[id] !== "nuevo") return false; st.etapas[id] = "contactado"; return true; },
    async soltarLead(id){ if(st.etapas[id] === "contactado") st.etapas[id] = "nuevo"; },
    async seguimientoInicial(id, hecho){ st.seguimientos[id] = hecho; },
    async inmueble(){ return { id: 7, titulo: "Apartamento en Mazurén" }; },
    async asesor(){ return { id: "ang", telefono: "3009998877" }; },
    async contactoPorAvisoEnviado(wamid){ return wamid === "wamid.X" ? "c1" : null; },
    async contactoPorId(id){ return st.leads.find((c) => c.id === id) || null; }
  };
  const enviarPrimero = op.enviarPrimero || (async (p) => { st.enviados.push(p); return { ok: true, wamid: "wamid.X" }; });
  const enviarWhatsapp = async (destino, salidas) => { st.enviados.push({ destino, salidas }); return ["wamid.A"]; };
  const tarea = crearPrimerosAuto({ repo, enviarWhatsapp, enviarPrimero, aprobada: op.aprobada || (async () => true), ahora: () => op.ahora || DIA });
  return { st, tarea };
}

test("con las plantillas aprobadas le escribe al lead, lo pasa a contactado y cierra el día 0", async () => {
  const { st, tarea } = armar();
  const r = await tarea.correr();
  assert.equal(r.enviados, 1);
  assert.deepEqual(st.enviados[0], { contactoId: "c1", sistema: true });
  assert.equal(st.etapas.c1, "contactado");
  assert.equal(st.seguimientos.c1, true);
});

test("mientras Meta no apruebe las plantillas no hace nada", async () => {
  const { st, tarea } = armar({ aprobada: async (n) => n !== "primer_mensaje_interesado" });
  const r = await tarea.correr();
  assert.equal(r.estado, "esperando_meta");
  assert.deepEqual(r.faltan, ["primer_mensaje_interesado"]);
  assert.equal(st.pedidosLeads.length, 0);
  assert.equal(st.etapas.c1, "nuevo");
});

test("de noche o con WhatsApp apagado no escribe", async () => {
  let x = armar({ ahora: new Date("2026-12-22T03:00:00Z") }); // 10:00 p. m. en Bogotá
  assert.equal((await x.tarea.correr()).estado, "fuera_de_horario");
  x = armar({ apagado: true });
  assert.equal((await x.tarea.correr()).estado, "whatsapp_apagado");
  assert.equal(x.st.enviados.length, 0);
});

test("sin celular válido le avisa a Angélica una sola vez y el lead queda en nuevo", async () => {
  const { st, tarea } = armar({ leads: [lead("c2", { telefono: "12345" })] });
  const r = await tarea.correr();
  assert.equal(r.sin_whatsapp, 1);
  assert.equal(st.etapas.c2, "nuevo");
  const aviso = st.enviados[0];
  assert.equal(aviso.destino, "573009998877");
  assert.equal(aviso.salidas[0].nombre, "lead_lomi_asesor");
  assert.equal(aviso.salidas[0].parametros[1], "Apartamento en Mazurén");
  assert.match(aviso.salidas[0].parametros[2], /celular/);
  assert.equal(aviso.salidas[0].boton, "c2");
  assert.equal(st.avisos[0].datos.aviso, "sin_whatsapp");
  await tarea.correr();
  assert.equal(st.enviados.length, 1);
});

test("si el envío falla, suelta el lead y no lo reintenta cada 5 minutos", async () => {
  const { st, tarea } = armar({ enviarPrimero: async () => ({ ok: false, codigo: "whatsapp" }) });
  const r = await tarea.correr();
  assert.equal(r.fallidos, 1);
  assert.equal(st.etapas.c1, "nuevo");
  assert.equal(st.avisos[0].datos.aviso, "primer_mensaje_fallido");
  const r2 = await tarea.correr();
  assert.equal(r2.fallidos, 0);
});

test("si Meta dice que aún no está aprobado, para la vuelta y deja el lead en nuevo", async () => {
  const { st, tarea } = armar({ leads: [lead("c1"), lead("c3")], enviarPrimero: async () => ({ ok: false, codigo: "sin_aprobar" }) });
  const r = await tarea.correr();
  assert.equal(r.estado, "esperando_meta");
  assert.equal(st.etapas.c1, "nuevo");
  assert.equal(st.etapas.c3, "nuevo");
  assert.equal(st.avisos.length, 0);
});

test("un lead que otro proceso ya tomó no recibe dos mensajes", async () => {
  const { st, tarea } = armar({ leads: [lead("c1", { etapa: "contactado" })] });
  await tarea.correr();
  assert.equal(st.enviados.length, 0);
});

test("si Meta avisa que el primer mensaje no se entregó, vuelve a nuevo y avisa a Angélica", async () => {
  const { st, tarea } = armar();
  st.etapas.c1 = "contactado"; st.seguimientos.c1 = true;
  const n = await tarea.atenderFallidos([{ idMensaje: "wamid.X", codigo: 131026 }, { idMensaje: "wamid.otro", codigo: 1 }]);
  assert.equal(n, 1);
  assert.equal(st.etapas.c1, "nuevo");
  assert.equal(st.seguimientos.c1, false);
  assert.match(st.enviados[0].salidas[0].parametros[2], /no tiene WhatsApp/);
});

test("ventana: 2 horas de día; antes de las 9 a. m., desde las 7 p. m. de ayer; nunca los de los últimos 5 minutos", () => {
  let v = ventana(DIA);
  assert.equal(v.desde.toISOString(), "2026-12-22T13:00:00.000Z");
  assert.equal(v.hasta.toISOString(), "2026-12-22T14:55:00.000Z");
  v = ventana(new Date("2026-12-22T12:10:00Z")); // 7:10 a. m.
  assert.equal(v.desde.toISOString(), "2026-12-22T00:00:00.000Z"); // 7:00 p. m. del 21
  assert.equal(horaBogota(DIA), 10);
});

test("WhatsApp: el envío devuelve el id de Meta y se leen los avisos de entrega fallida", async () => {
  const enviar = whatsapp.crearEnvio({ idNumero: "1", token: "t", fetch: async () => ({ ok: true, json: async () => ({ messages: [{ id: "wamid.Z" }] }) }) });
  assert.deepEqual(await enviar("573001112233", [{ tipo: "texto", texto: "hola" }]), ["wamid.Z"]);
  const f = whatsapp.leerFallidos({ entry: [{ changes: [{ value: { statuses: [
    { id: "wamid.Z", status: "failed", recipient_id: "573001112233", errors: [{ code: 131026 }] },
    { id: "wamid.Y", status: "delivered" }
  ] } }] }] });
  assert.deepEqual(f, [{ idMensaje: "wamid.Z", destino: "573001112233", codigo: 131026 }]);
});

test("sin WhatsApp: el lead va al asesor del inmueble y Angélica recibe el aviso con el recorrido", async () => {
  const { crearAvisoSinWhatsapp } = require("../api/_lib/primeros-auto.js");
  const enviados = [], notas = [], cambios = [];
  const repo = {
    async avisoYaEnviado(){ return false; },
    async inmueble(){ return { id: 36, titulo: "Apto Lyon I", asesor_id: "salo" }; },
    async asesor(id){ return id === "salo" ? { id, nombre_completo: "Salomón Mazabell Torres Barrera", telefono: "3224141474" } : { id, nombre_completo: "Angélica", telefono: "3003300343" }; },
    async actualizarContacto(id, c){ cambios.push(c); },
    async anotarContacto(id, texto, datos){ notas.push({ texto, datos }); }
  };
  const avisar = crearAvisoSinWhatsapp({ repo, enviarWhatsapp: async (d, s) => { enviados.push({ d, s: s[0] }); } });
  await avisar({ id: "c9", nombre: "Dayana Lemus", telefono: "3102932423", propiedad_id: "36", canal: "fincaraiz" }, "WhatsApp no le entregó el mensaje de Lomi");
  assert.equal(enviados[0].d, "573224141474");
  assert.equal(enviados[0].s.nombre, "lead_lomi_asesor");
  assert.equal(enviados[1].d, "573003300343");
  assert.equal(enviados[1].s.nombre, "lead_lomi_angelica");
  assert.equal(enviados[1].s.parametros[3], "Salomón");
  assert.equal(enviados[1].s.boton, "r-c9");
  assert.deepEqual(cambios[0], { asesor_id: "salo" });
  assert.match(notas[0].texto, /Se le pasó a Salomón/);
});
