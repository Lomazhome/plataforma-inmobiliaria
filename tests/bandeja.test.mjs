// Pruebas de la Bandeja del panel (api/_lib/bandeja.js y el modo «bandeja_enviar» de
// api/mensajeria-simulador.js): el equipo contesta por WhatsApp desde bandeja.html.
// No llaman a Meta ni a Supabase: usan dependencias falsas en memoria.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const { crearEnvioEquipo, dentroDeVentana, NOTA_VENTANA } = require("../api/_lib/bandeja.js");

const CONV_ID = "11111111-2222-4333-8444-555555555555";
const OTRA_ID = "99999999-2222-4333-8444-555555555555";
const AHORA = new Date("2026-12-18T15:00:00Z");
const HACE = (horas) => new Date(AHORA.getTime() - horas * 3600 * 1000).toISOString();

function repoFalso(opciones){
  opciones = opciones || {};
  const st = {
    perfiles: Object.assign({ "u-angelica": true, "u-inactivo": false }, opciones.perfiles || {}),
    convs: opciones.convs || [{ id: CONV_ID, canal: "whatsapp", id_externo: "573209998877", atendido_por: "agente", estado: "informando", motivo_humano: null }],
    msgs: opciones.msgs || [{ id: "m1", conversacion_id: CONV_ID, direccion: "entrada", contenido: "Hola", created_at: HACE(2) }],
    cambios: []
  };
  return {
    st,
    async perfilActivo(id){ return !!st.perfiles[id]; },
    async conversacionPorId(id){ return st.convs.find((c) => c.id === id) || null; },
    async ultimaEntrada(cid){ const e = st.msgs.filter((m) => m.conversacion_id === cid && m.direccion === "entrada"); return e[e.length - 1] || null; },
    async guardarMensaje(fila){ if(opciones.guardarFalla) throw new Error("Supabase POST msj_mensajes → 500: Failing row contains (secreto)"); const m = Object.assign({ id: "m" + (st.msgs.length + 1), created_at: AHORA.toISOString() }, fila); st.msgs.push(m); return m; },
    async actualizarConversacion(id, cambios){ const c = st.convs.find((x) => x.id === id); Object.assign(c, cambios); st.cambios.push(cambios); return c; }
  };
}

function armar(opciones){
  const repo = repoFalso(opciones);
  const enviados = [];
  const enviarWhatsapp = (opciones && opciones.enviarWhatsapp) || (async (destino, salidas) => { enviados.push({ destino, salidas }); });
  const enviar = crearEnvioEquipo({ repo, enviarWhatsapp, ahora: () => AHORA });
  return { repo, enviados, enviar };
}

test("ventana de 24 horas: dentro, en el borde y sin mensajes del cliente", () => {
  assert.equal(dentroDeVentana(HACE(1), AHORA), true);
  assert.equal(dentroDeVentana(HACE(23.9), AHORA), true);
  assert.equal(dentroDeVentana(HACE(24), AHORA), false);
  assert.equal(dentroDeVentana(HACE(30), AHORA), false);
  assert.equal(dentroDeVentana(null, AHORA), false);
  assert.equal(dentroDeVentana("no es fecha", AHORA), false);
});

test("envía por WhatsApp, guarda la fila del equipo y deja la conversación en manos del equipo", async () => {
  const { repo, enviados, enviar } = armar();
  const r = await enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "  Hola, te escribe Angélica de LoMaz.  " });
  assert.equal(r.ok, true);
  assert.deepEqual(enviados, [{ destino: "573209998877", salidas: [{ tipo: "texto", texto: "Hola, te escribe Angélica de LoMaz." }] }]);
  const fila = repo.st.msgs[repo.st.msgs.length - 1];
  assert.equal(fila.direccion, "salida");
  assert.equal(fila.tipo, "texto");
  assert.equal(fila.procesado, true);
  assert.equal(fila.contenido, "Hola, te escribe Angélica de LoMaz.");
  assert.equal(fila.herramienta_usada, "equipo:u-angelica");
  assert.equal(repo.st.convs[0].atendido_por, "humano");
  assert.equal(repo.st.convs[0].estado, "humano");
  assert.equal(repo.st.convs[0].ultimo_mensaje_at, AHORA.toISOString());
  assert.equal(r.aviso, null);
});

test("fuera de las 24 horas no envía nada ni guarda nada", async () => {
  const { repo, enviados, enviar } = armar({ msgs: [{ id: "m1", conversacion_id: CONV_ID, direccion: "entrada", created_at: HACE(26) }, { id: "m2", conversacion_id: CONV_ID, direccion: "salida", created_at: HACE(1) }] });
  const r = await enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Hola" });
  assert.equal(r.ok, false);
  assert.equal(r.http, 409);
  assert.equal(r.codigo, "fuera_de_ventana");
  assert.equal(r.mensaje, NOTA_VENTANA);
  assert.equal(enviados.length, 0);
  assert.equal(repo.st.msgs.length, 2);
  assert.equal(repo.st.cambios.length, 0);
});

test("si el cliente nunca escribió, tampoco se puede mandar texto libre", async () => {
  const { enviados, enviar } = armar({ msgs: [] });
  const r = await enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Hola" });
  assert.equal(r.codigo, "fuera_de_ventana");
  assert.equal(enviados.length, 0);
});

test("rechaza a quien no es del equipo activo", async () => {
  for (const usuarioId of [null, "u-inactivo", "u-desconocido"]) {
    const { repo, enviados, enviar } = armar();
    const r = await enviar({ usuarioId, conversacionId: CONV_ID, texto: "Hola" });
    assert.equal(r.ok, false);
    assert.equal(r.http, 403);
    assert.equal(enviados.length, 0);
    assert.equal(repo.st.cambios.length, 0);
  }
});

test("rechaza mensaje vacío, muy largo, conversación inválida, inexistente o de otro canal", async () => {
  const otra = { id: OTRA_ID, canal: "instagram", id_externo: "ig-1", atendido_por: "agente" };
  const casos = [
    [{ conversacionId: CONV_ID, texto: "   " }, 400, "vacio"],
    [{ conversacionId: CONV_ID, texto: "a".repeat(4097) }, 400, "muy_largo"],
    [{ conversacionId: "1; drop table", texto: "Hola" }, 400, "sin_conversacion"],
    [{ conversacionId: "aaaaaaaa-2222-4333-8444-555555555555", texto: "Hola" }, 404, "no_existe"],
    [{ conversacionId: OTRA_ID, texto: "Hola" }, 400, "otro_canal"]
  ];
  for (const [pedido, http, codigo] of casos) {
    const { enviados, enviar } = armar({ convs: [{ id: CONV_ID, canal: "whatsapp", id_externo: "573209998877" }, otra], msgs: [{ conversacion_id: OTRA_ID, direccion: "entrada", created_at: HACE(1) }, { conversacion_id: CONV_ID, direccion: "entrada", created_at: HACE(1) }] });
    const r = await enviar(Object.assign({ usuarioId: "u-angelica" }, pedido));
    assert.equal(r.http, http, codigo);
    assert.equal(r.codigo, codigo);
    assert.equal(enviados.length, 0);
  }
});

test("si WhatsApp falla, no se guarda nada y el error es claro (sin texto ni token en los logs)", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    const { repo, enviar } = armar({ enviarWhatsapp: async () => { throw new Error('WhatsApp 400: {"error":{"message":"(#131047) Re-engagement message","code":131047}}'); } });
    const r = await enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Texto privado del cliente" });
    assert.equal(r.codigo, "fuera_de_ventana");
    assert.equal(repo.st.cambios.length, 0);

    const otro = armar({ enviarWhatsapp: async () => { throw new Error("WhatsApp 500: caído"); } });
    const r2 = await otro.enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Texto privado del cliente" });
    assert.equal(r2.http, 502);
    assert.match(r2.mensaje, /WhatsApp no dejó enviar/);

    const sinVars = armar({ enviarWhatsapp: async () => { throw new Error("Faltan WA_PHONE_NUMBER_ID o WA_TOKEN en Vercel."); } });
    const r3 = await sinVars.enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Hola" });
    assert.equal(r3.http, 503);
  } finally {
    console.error = original;
  }
  assert.ok(logs.length >= 2);
  assert.ok(logs.every((l) => !/Texto privado|Bearer/.test(l)), logs.join("\n"));
});

test("si el mensaje salió pero no se pudo guardar, responde bien con un aviso (para no enviarlo dos veces)", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  let r, enviados;
  try {
    const x = armar({ guardarFalla: true });
    enviados = x.enviados;
    r = await x.enviar({ usuarioId: "u-angelica", conversacionId: CONV_ID, texto: "Hola" });
  } finally {
    console.error = original;
  }
  assert.equal(r.ok, true);
  assert.equal(enviados.length, 1);
  assert.match(r.aviso, /no quedó guardado/);
  assert.ok(logs.every((l) => !/secreto/.test(l)), logs.join("\n"));
});

test("el endpoint del panel pide sesión antes de enviar desde la bandeja", async () => {
  const handler = require("../api/mensajeria-simulador.js");
  const req = { method: "POST", headers: {}, body: { modo: "bandeja_enviar", conversacion_id: CONV_ID, texto: "Hola" } };
  const res = { statusCode: 0, cabeceras: {}, cuerpo: "", setHeader(k, v){ this.cabeceras[k] = v; }, end(t){ this.cuerpo = t; } };
  await handler(req, res);
  assert.equal(res.statusCode, 401);
  assert.equal(JSON.parse(res.cuerpo).ok, false);
});

test("la página de la bandeja usa el endpoint autenticado y el panel la enlaza", () => {
  const html = leer("bandeja.html");
  assert.match(html, /\/api\/mensajeria-simulador/);
  assert.match(html, /bandeja_enviar/);
  assert.match(html, /Authorization/);
  assert.match(html, /name="robots" content="noindex"/);
  assert.ok(!/SUPABASE_SERVICE_KEY|service_role/.test(html));
  assert.match(leer("dashboard.html"), /href="bandeja\.html"/);
  assert.match(leer("lomaz-admin-nav.js"), /bandeja\.html/);
});
