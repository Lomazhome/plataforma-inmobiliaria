// Pruebas del primer mensaje al interesado por la línea de Lomi (api/_lib/primer-mensaje.js y el
// modo «primer_mensaje» de api/mensajeria-simulador.js). No llaman a Meta ni a Supabase.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { crearPrimerMensaje, idYoutube, inmuebleEnFrase, portalEnFrase, primerNombre, celular } = require("../api/_lib/primer-mensaje.js");

const CID = "11111111-2222-4333-8444-555555555555";
const AHORA = new Date("2026-12-19T21:00:00Z");

function armar(op){
  op = op || {};
  const st = {
    contacto: Object.assign({ id: CID, nombre: "MARÍA pérez", telefono: "3201234567", tipo: "interesado", etapa: "nuevo", propiedad_id: "7", canal: "metrocuadrado" }, op.contacto || {}),
    inmueble: op.inmueble === null ? null : Object.assign({ id: 7, tipo_propiedad: "Apartamento", barrio: "Mazurén", video_url: "https://www.youtube.com/watch?v=abcDEF12345&t=3" }, op.inmueble || {}),
    avisos: op.avisos || [], convs: [], msgs: [], cambios: []
  };
  const repo = {
    async perfilActivo(id){ return id === "u-ok"; },
    async contactoPorId(id){ return id === CID ? st.contacto : null; },
    async inmueble(){ return st.inmueble; },
    async avisoYaEnviado(id, tipo){ return st.avisos.some((a) => a.contacto_id === id && a.datos && a.datos.aviso === tipo); },
    async anotarContacto(id, texto, datos){ st.avisos.push({ contacto_id: id, texto, datos }); },
    async conversacion(canal, ext, nombre){ let c = st.convs.find((x) => x.id_externo === ext); if(!c){ c = { id: "conv1", canal, id_externo: ext, nombre }; st.convs.push(c); } return c; },
    async actualizarConversacion(id, cambios){ st.cambios.push(cambios); return Object.assign(st.convs.find((x) => x.id === id), cambios); },
    async guardarMensaje(f){ st.msgs.push(f); return f; }
  };
  const enviados = [];
  const enviarWhatsapp = op.enviarWhatsapp || (async (destino, salidas) => { enviados.push({ destino, salidas }); });
  return { st, enviados, enviar: crearPrimerMensaje({ repo, enviarWhatsapp, ahora: () => AHORA, plantillaAprobada: op.plantillaAprobada }) };
}

test("envía la plantilla con video, abre la conversación con el inmueble y lo anota", async () => {
  const { st, enviados, enviar } = armar();
  const r = await enviar({ usuarioId: "u-ok", contactoId: CID });
  assert.equal(r.ok, true);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].destino, "573201234567");
  const s = enviados[0].salidas[0];
  assert.equal(s.nombre, "primer_mensaje_interesado_video");
  assert.deepEqual(s.parametros, ["María", "el apartamento en Mazurén", "Metrocuadrado"]);
  assert.equal(s.boton, "abcDEF12345");
  assert.equal(st.convs[0].contacto_id, CID);
  assert.equal(st.convs[0].propiedad_actual_id, 7);
  assert.equal(st.msgs[0].tipo, "plantilla");
  assert.match(st.msgs[0].herramienta_usada, /^equipo:u-ok$/);
  assert.match(st.msgs[0].contenido, /entre semana o el fin de semana/);
  assert.equal(st.avisos[0].datos.aviso, "primer_mensaje");
});

test("sin video usa la plantilla sin botón", async () => {
  const { enviados, enviar } = armar({ inmueble: { video_url: "", tipo_propiedad: "Casa", barrio: "Cota" }, contacto: { canal: "fincaraiz" } });
  await enviar({ usuarioId: "u-ok", contactoId: CID });
  const s = enviados[0].salidas[0];
  assert.equal(s.nombre, "primer_mensaje_interesado");
  assert.equal(s.boton, undefined);
  assert.deepEqual(s.parametros.slice(1), ["la casa en Cota", "Finca Raíz"]);
});

test("no lo envía dos veces", async () => {
  const { enviados, enviar } = armar();
  assert.equal((await enviar({ usuarioId: "u-ok", contactoId: CID })).ok, true);
  const r = await enviar({ usuarioId: "u-ok", contactoId: CID });
  assert.equal(r.codigo, "repetido");
  assert.equal(enviados.length, 1);
});

test("frena a propietarios, leads cerrados, sin celular, sin inmueble y usuarios inactivos", async () => {
  assert.equal((await armar({ contacto: { tipo: "propietario" } }).enviar({ usuarioId: "u-ok", contactoId: CID })).codigo, "propietario");
  assert.equal((await armar({ contacto: { etapa: "perdido" } }).enviar({ usuarioId: "u-ok", contactoId: CID })).codigo, "cerrado");
  assert.equal((await armar({ contacto: { telefono: "601 555" } }).enviar({ usuarioId: "u-ok", contactoId: CID })).codigo, "sin_celular");
  assert.equal((await armar({ contacto: { propiedad_id: null } }).enviar({ usuarioId: "u-ok", contactoId: CID })).codigo, "sin_inmueble");
  assert.equal((await armar().enviar({ usuarioId: "u-otro", contactoId: CID })).codigo, "sin_permiso");
});

test("si Meta no aprobó la plantilla lo dice claro y no anota nada", async () => {
  const { st, enviar } = armar({ enviarWhatsapp: async () => { throw new Error('WhatsApp 404: {"error":{"code":132001,"message":"Template name does not exist"}}'); } });
  const r = await enviar({ usuarioId: "u-ok", contactoId: CID });
  assert.equal(r.codigo, "sin_aprobar");
  assert.equal(st.avisos.length, 0);
  assert.equal(st.msgs.length, 0);
});

test("ayudantes: video, frase del inmueble, portal, nombre y celular", () => {
  assert.equal(idYoutube("https://youtu.be/XJ5vVJgWs0I?si=zz"), "XJ5vVJgWs0I");
  assert.equal(idYoutube("https://youtube.com/shorts/PW0r5b2psp8?si=zz"), "PW0r5b2psp8");
  assert.equal(idYoutube("https://www.youtube.com/embed/3LOoMuZTXn8?si=zz"), "3LOoMuZTXn8");
  assert.equal(idYoutube(""), null);
  assert.equal(inmuebleEnFrase({ tipo_propiedad: "Local", barrio: "" }), "el local");
  assert.equal(inmuebleEnFrase(null), "el inmueble");
  assert.equal(portalEnFrase({ canal: "algo" }), "nuestra página");
  assert.equal(primerNombre("3201234567"), "");
  assert.equal(celular("+57 320 123 4567"), "573201234567");
});

test("el panel tiene el botón y el servidor el modo", () => {
  const html = leer("contactos.html");
  assert.match(html, /Enviar con Lomi/);
  assert.match(html, /modo:'primer_mensaje'/);
  assert.match(leer("api/mensajeria-simulador.js"), /modo === "primer_mensaje"/);
});

test("automático (sistema): sin usuario y sin inmueble enlazado dice «el inmueble» y guarda el id de Meta", async () => {
  const { st, enviados, enviar } = armar({ contacto: { propiedad_id: null }, inmueble: null, enviarWhatsapp: async (d, s) => { enviados.push({ destino: d, salidas: s }); return ["wamid.Q"]; } });
  const r = await enviar({ sistema: true, contactoId: CID });
  assert.equal(r.ok, true);
  assert.deepEqual(enviados[0].salidas[0].parametros, ["María", "el inmueble", "Metrocuadrado"]);
  assert.equal(enviados[0].salidas[0].nombre, "primer_mensaje_interesado");
  assert.equal(st.avisos[0].datos.wamid, "wamid.Q");
  assert.equal(st.avisos[0].datos.por, "auto");
  assert.equal(st.msgs[0].herramienta_usada, "auto:primer_mensaje");
  assert.equal(st.convs[0].propiedad_actual_id, undefined);
});

test("usa el guion de la rutina: inmueble sin enlazar y visita ya agendada (solo si Meta aprobó la plantilla)", async () => {
  const { visitaDeGuion, inmuebleDeGuion } = require("../api/_lib/primer-mensaje.js");
  const guion = "Hola Brayan, te escribimos de LoMaz Home por el apartaestudio en arriendo en El Redil que viste en Metrocuadrado. Ya tenemos visita mañana miércoles 23 a las 10:00 a. m., ¿te sumas?";
  assert.equal(visitaDeGuion(guion), "miércoles 23 a las 10:00 a. m.");
  assert.equal(inmuebleDeGuion(guion), "el apartaestudio en arriendo en El Redil");
  assert.equal(visitaDeGuion("Ya tenemos visita mañana a las 2:00 p. m."), null);

  for(const aprobada of [false, true]){
    const enviados = [];
    const { enviar } = armar({ contacto: { propiedad_id: null, primer_mensaje: guion }, inmueble: null, enviarWhatsapp: async (d, s) => { enviados.push(s[0]); return ["w"]; } });
    const r = await enviar({ sistema: true, contactoId: CID });
    assert.equal(r.ok, true);
    assert.equal(enviados[0].parametros[1], "el apartaestudio en arriendo en El Redil");
    assert.equal(enviados[0].nombre, "primer_mensaje_interesado");
  }
});

test("con la plantilla de visita aprobada invita a la visita ya agendada", async () => {
  const enviados = [];
  const guion = "Hola Juan, te escribimos de LoMaz Home por el apartamento que viste en Metrocuadrado. Ya tenemos visita mañana martes 22 a las 2:00 p. m., ¿te sumas?";
  const { st, enviar } = armar({ contacto: { primer_mensaje: guion }, plantillaAprobada: async (n) => n === "primer_mensaje_visita_video", enviarWhatsapp: async (d, s) => { enviados.push(s[0]); return ["w"]; } });
  const r = await enviar({ sistema: true, contactoId: CID });
  assert.equal(r.ok, true);
  assert.equal(enviados[0].nombre, "primer_mensaje_visita_video");
  assert.deepEqual(enviados[0].parametros, ["María", "el apartamento en Mazurén", "Metrocuadrado", "martes 22 a las 2:00 p. m."]);
  assert.match(st.msgs[0].contenido, /Ya tenemos visita programada el martes 22 a las 2:00 p\. m\., ¿te sumas\?/);
});

test("Lomi no le contesta al saludo automático de otro negocio justo después del primer mensaje", () => {
  const { interno } = require("../api/_lib/agente-mensajeria.js");
  const ahora = new Date("2026-12-22T01:10:30Z").getTime();
  const hist = [{ direccion: "salida", tipo: "plantilla", created_at: "2026-12-22T01:10:14Z" }, { direccion: "entrada", tipo: "texto", created_at: "2026-12-22T01:10:25Z" }];
  const auto = [{ contenido: "Bienvenido(a) a Interior Planner. Gracias por contactarnos. Te responderemos muy pronto." }];
  assert.equal(interno.esAutorespuesta(auto, hist, ahora), true);
  assert.equal(interno.esAutorespuesta([{ contenido: "Hola, sí me interesa, ¿cuánto vale la administración?" }], hist, ahora), false);
  assert.equal(interno.esAutorespuesta(auto, hist, ahora + 10 * 60 * 1000), false);
  assert.equal(interno.esAutorespuesta(auto, hist.concat([{ direccion: "salida", tipo: "texto", created_at: "2026-12-22T01:10:28Z" }]), ahora), false);
});
