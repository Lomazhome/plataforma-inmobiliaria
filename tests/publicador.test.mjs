// Publicador en redes: que nada salga sin aprobación, ni dos veces, ni en otra cuenta.
// Las redes y la base de datos son de mentira: estas pruebas no publican nada.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer, listarArchivos } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const cifrado = require("../api/_lib/redes/cifrado.js");
const reglas = require("../api/_lib/redes/reglas.js");
const meta = require("../api/_lib/redes/meta.js");
const threads = require("../api/_lib/redes/threads.js");
const { crearMotor } = require("../api/_lib/redes/motor.js");
const { crearDatos } = require("../api/_lib/redes/datos.js");
const { interno } = require("../api/redes.js");

const CLAVE = Buffer.alloc(32, 7).toString("base64");
const PIEZA = "11111111-1111-4111-8111-111111111111";
const HOY = new Date("2027-01-15T17:00:00Z");
const VIDEO = { ruta: PIEZA + "/video-1.mp4", tipo: "video", ancho: 1080, alto: 1920, duracion: 60, peso: 4e7 };
const foto = (n, ancho = 1080, alto = 1350) => ({ ruta: `${PIEZA}/foto-${n}.jpg`, tipo: "imagen", ancho, alto, peso: 5e5 });

let serie = 0;
function pub(cambios) {
  serie++;
  return { id: `22222222-2222-4222-8222-${String(serie).padStart(12, "0")}`, codigo: "abc" + String(serie).padStart(4, "2"), pieza_id: PIEZA, titulo: "Reel", red: "instagram", formato: "reel",
    texto: "Lee la guía en el blog.", comentario: null, archivos: [VIDEO], portada: PIEZA + "/portada-1.jpg", destino_url: "https://www.lomazhome.com/blog/guia",
    programada_para: HOY.toISOString(), estado: "por_aprobar", avance: {}, intentos: 0, tomada_hasta: null, updated_at: "v" + serie, ...cambios };
}

// Base de datos de mentira con las mismas funciones de datos.js.
function base(filas) {
  const con = (red, id) => ({ red, cuenta_id: id, cuenta_nombre: "@lomazhome", credencial: cifrado.cifrar("token-" + red, CLAVE, red), vence_en: null, estado: "activa" });
  const conexiones = { instagram: con("instagram", "ig1"), facebook: con("facebook", "fb1"), threads: con("threads", "th1") };
  let v = 0;
  const buscar = (id) => filas.find((f) => f.id === id);
  const poner = (f, c) => { Object.assign(f, structuredClone(c), { updated_at: "n" + ++v }); return structuredClone(f); };
  return {
    filas, con: conexiones,
    persona: async (id) => ({ sal: { id, rol_id: 1 }, ang: { id, rol_id: 4 }, jose: { id, rol_id: 6 } })[id] || null,
    conexion: async (r) => conexiones[r] || null,
    conexiones: async () => Object.values(conexiones),
    guardarConexion: async (f) => { conexiones[f.red] = f; },
    cambiarConexion: async (r, c) => { Object.assign(conexiones[r], c); },
    borrarConexion: async (r) => { delete conexiones[r]; },
    publicacion: async (id) => structuredClone(buscar(id) || null),
    dePieza: async (p) => structuredClone(filas.filter((f) => f.pieza_id === p && f.estado !== "cancelada")),
    tablero: async () => structuredClone(filas),
    pendientes: async (t) => filas.filter((f) => ["aprobada", "publicando"].includes(f.estado) && f.programada_para <= t && (!f.tomada_hasta || f.tomada_hasta < t)).map((f) => ({ id: f.id })),
    crear: async (n) => { filas.push(...n.map((x) => pub({ archivos: [], portada: null, estado: "por_aprobar", ...x }))); },
    cambiarSiIgual: async (id, ver, c) => { const f = buscar(id); return f && f.updated_at === ver ? poner(f, c) : null; },
    cambiar: async (id, c) => poner(buscar(id), c),
    tomar: async (id, t, hasta) => { const f = buscar(id); return ["aprobada", "publicando"].includes(f.estado) && (!f.tomada_hasta || f.tomada_hasta < t) ? poner(f, { estado: "publicando", tomada_hasta: hasta }) : null; },
    interesados: async () => ({}), publicadasAntesDe: async () => [], borrarArchivos: async () => {},
    enlaceTemporal: async (r) => "https://archivos.test/" + r + "?token=x"
  };
}

// Red de mentira: anota cada llamada y responde lo que digan las reglas (la primera que coincida).
function red(respuestas) {
  const llamadas = [];
  const traer = async (url, o = {}) => {
    const l = { m: o.method || "GET", url: String(url), cuerpo: Object.fromEntries(new URLSearchParams(o.body || "")), cab: o.headers || {} };
    llamadas.push(l);
    for (const [clave, r] of respuestas) {
      const [m, trozo] = clave.split(" ");
      if (m === l.m && l.url.includes(trozo)) {
        const x = typeof r === "function" ? r(l, llamadas) : r;
        if (x instanceof Error) throw x;
        return { ok: !x.error, status: x.error ? x.http || 400 : 200, json: async () => x };
      }
    }
    throw new Error("Llamada no esperada: " + l.m + " " + l.url);
  };
  return { traer, llamadas, de: (m, t) => llamadas.filter((l) => l.m === m && l.url.includes(t)) };
}
const IG_BIEN = [["POST /media_publish", { id: "pub9" }], ["POST /ig1/media", { id: "cont1" }], ["GET /cont1", { status_code: "FINISHED" }], ["GET /pub9", { permalink: "https://www.instagram.com/reel/x/" }], ["POST /pub9/comments", { id: "com1" }]];

function motor(datos, r, extra = {}) {
  let t = HOY.getTime() + 60000;
  return crearMotor({ datos, clave: CLAVE, ahora: () => new Date(t), esperar: async (ms) => { t += ms; }, redes: { instagram: meta.crearInstagram(r.traer), facebook: meta.crearFacebook(r.traer), threads: threads.crearThreads(r.traer) }, ...extra });
}
function aprobada(cambios, cuenta) {
  const p = pub({ estado: "aprobada", ...cambios });
  p.sello = cifrado.sellar(p, cuenta || { instagram: "ig1", facebook: "fb1", threads: "th1" }[p.red], CLAVE);
  return p;
}
const acciones = (datos, ahora = HOY) => interno.crearAcciones({ datos, clave: CLAVE, ahora: () => ahora, apps: { meta: { id: "1", secreto: "s" }, threads: {} } });

// ---------- Credenciales ----------

test("la credencial se guarda ilegible, no sirve para otra red ni con otra clave", () => {
  const c = cifrado.cifrar("EAAB-secreta", CLAVE, "instagram");
  assert.ok(!c.includes("secreta"));
  assert.equal(cifrado.descifrar(c, CLAVE, "instagram"), "EAAB-secreta");
  assert.throws(() => cifrado.descifrar(c, CLAVE, "facebook"));
  assert.throws(() => cifrado.descifrar(c, Buffer.alloc(32, 8).toString("base64"), "instagram"));
  assert.throws(() => cifrado.cifrar("x", "", "instagram"), /META_APP_SECRET/);
  const m = cifrado.claveMaestra("a".repeat(32));
  assert.equal(cifrado.descifrar(cifrado.cifrar("x", m, "threads"), m, "threads"), "x");
  assert.notEqual(m, cifrado.claveMaestra("b".repeat(32)));
  assert.equal(cifrado.claveMaestra(""), null);
  assert.equal(cifrado.claveMaestra("corto"), null);
});

test("la pantalla nunca recibe credenciales ni el sello", async () => {
  const sql = [];
  const d = crearDatos("llave", { base: "https://x.test", traer: async (u) => { sql.push(u); return { ok: true, text: async () => "[]" }; } });
  await d.conexiones();
  assert.ok(!sql[0].includes("credencial") && !sql[0].includes("select=*"));
  const t = await acciones(base([aprobada({})])).tablero();
  assert.ok(!("sello" in t.publicaciones[0]) && !("avance" in t.publicaciones[0]));
});

// ---------- Nada sale sin aprobación ----------

test("sin aprobar no sale, aunque ya sea la hora", async () => {
  const r = red([]);
  assert.deepEqual(await motor(base([pub({})]), r).avanzar(), {});
  assert.equal(r.llamadas.length, 0);
});

test("marcarla como aprobada en la base, sin el botón, no alcanza: no sale y vuelve a por aprobar", async () => {
  for (const sello of [null, "inventado"]) {
    const datos = base([pub({ estado: "aprobada", sello })]), r = red([]);
    await motor(datos, r).avanzar();
    assert.equal(datos.filas[0].estado, "por_aprobar");
    assert.equal(r.llamadas.length, 0);
  }
});

test("si cambia el texto, el archivo, la portada, el enlace, la hora o la cuenta después de aprobar, no sale", async () => {
  const cambios = [{ texto: "otro" }, { comentario: "otro" }, { archivos: [{ ...VIDEO, ruta: PIEZA + "/otro-9.mp4" }] }, { portada: PIEZA + "/otra-9.jpg" }, { destino_url: "https://www.lomazhome.com/otra" }, { programada_para: "2027-01-15T16:59:00.000Z" }];
  for (const c of cambios) {
    const datos = base([{ ...aprobada({}), ...c }]), r = red([]);
    await motor(datos, r).avanzar();
    assert.equal(datos.filas[0].estado, "por_aprobar", JSON.stringify(c));
    assert.equal(r.llamadas.length, 0);
  }
  const datos = base([aprobada({}, "cuenta-vieja")]), r = red([]);
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "por_aprobar");
  assert.equal(r.llamadas.length, 0);
});

test("aprobar: solo Salomón y Angélica, y solo lo que vieron en pantalla", async () => {
  const p = pub({}), datos = base([p]), a = acciones(datos);
  await assert.rejects(a.aprobar({ publicaciones: [{ id: p.id, version: p.updated_at }] }, { id: "jose", rol_id: 6 }), /Solo Salomón o Angélica/);
  await assert.rejects(a.aprobar({ publicaciones: [{ id: p.id, version: "vieja" }] }, { id: "sal", rol_id: 1 }), /Recarga/);
  await assert.rejects(a.aprobar({ publicaciones: [{ id: p.id }] }, { id: "sal", rol_id: 1 }), /Recarga/);
  await a.aprobar({ publicaciones: [{ id: p.id, version: p.updated_at }] }, { id: "ang", rol_id: 4 });
  assert.equal(datos.filas[0].estado, "aprobada");
  assert.equal(datos.filas[0].aprobada_por, "ang");
  const r = red(IG_BIEN);
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "publicada");
});

test("si una de las tres no está lista, no se aprueba ninguna", async () => {
  const p = pub({}), q = pub({ red: "facebook", archivos: [] }), datos = base([p, q]);
  await assert.rejects(acciones(datos).aprobar({ publicaciones: [p, q].map((x) => ({ id: x.id, version: x.updated_at })) }, { id: "sal", rol_id: 1 }), /Falta el video/);
  assert.deepEqual(datos.filas.map((f) => f.estado), ["por_aprobar", "por_aprobar"]);
});

test("corregir una ya aprobada le quita la aprobación", async () => {
  const p = aprobada({}), datos = base([p]);
  await acciones(datos).guardar({ id: p.id, version: p.updated_at, texto: "Nuevo" });
  assert.equal(datos.filas[0].estado, "por_aprobar");
  assert.equal(datos.filas[0].sello, null);
});

// ---------- Nada sale dos veces ----------

test("dos relojes a la vez publican una sola vez", async () => {
  const datos = base([aprobada({})]), r = red(IG_BIEN);
  await Promise.all([motor(datos, r).avanzar(), motor(datos, r).avanzar()]);
  assert.equal(r.de("POST", "/media_publish").length, 1);
});

test("si se corta al publicar, no reintenta a ciegas: le pregunta a la red", async () => {
  for (const [estado, final] of [["PUBLISHED", "publicada"], ["FINISHED", "por_revisar"]]) {
    let corte = false;
    const datos = base([aprobada({})]);
    const r = red([["POST /media_publish", () => { corte = true; return new Error("se cayó"); }], ["POST /ig1/media", { id: "cont1" }], ["GET /cont1", () => ({ status_code: corte ? estado : "FINISHED" })]]);
    await motor(datos, r).avanzar();
    assert.equal(datos.filas[0].estado, "publicando");
    await motor(datos, r).avanzar();
    assert.equal(datos.filas[0].estado, final);
    assert.equal(r.de("POST", "/media_publish").length, 1);
  }
});

test("si falla el primer comentario, la publicación queda como publicada y avisa", async () => {
  const datos = base([aprobada({ comentario: "La guía: x" })]);
  const r = red([["POST /pub9/comments", { error: { code: 200, message: "no" } }], ...IG_BIEN]);
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "publicada");
  assert.match(datos.filas[0].error, /falta el primer comentario/);
  await motor(datos, r).avanzar();
  assert.equal(r.de("POST", "/media_publish").length, 1);
});

test("si pasaron más de 6 horas no sale sola", async () => {
  const datos = base([aprobada({ programada_para: "2027-01-15T10:00:00.000Z" })]), r = red([]);
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "por_revisar");
  assert.equal(r.llamadas.length, 0);
});

// ---------- Errores de la red ----------

test("un tropiezo se reintenta; al quinto queda fallida", async () => {
  const datos = base([aprobada({})]), r = red([["POST /ig1/media", { error: { code: 2 }, http: 500 }]]);
  for (let i = 0; i < 4; i++) { await motor(datos, r).avanzar(); assert.equal(datos.filas[0].estado, "publicando"); }
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "fallida");
});

test("si la red pide esperar justo al publicar, es seguro que no salió y se reintenta", async () => {
  let n = 0;
  const datos = base([aprobada({})]);
  const r = red([["POST /media_publish", () => (n++ ? { id: "pub9" } : { error: { code: 4 } })], ...IG_BIEN]);
  await motor(datos, r).avanzar();
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "publicada");
});

test("credencial vencida: la marca, la borra y lo dice en palabras", async () => {
  const datos = base([aprobada({})]), r = red([["POST /ig1/media", { error: { code: 190, message: "Session expired" } }]]);
  await motor(datos, r).avanzar();
  assert.equal(datos.con.instagram.estado, "vencida");
  assert.equal(datos.con.instagram.credencial, "");
  assert.match(datos.filas[0].error, /volver a conectar/);
});

test("un video que tarda se retoma en la vuelta siguiente sin subirlo otra vez", async () => {
  let listo = false;
  const datos = base([aprobada({})]);
  const r = red([["GET /cont1", () => ({ status_code: listo ? "FINISHED" : "IN_PROGRESS" })], ...IG_BIEN]);
  assert.deepEqual(Object.values(await motor(datos, r).avanzar()), ["procesando"]);
  listo = true;
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "publicada");
  assert.equal(r.llamadas.filter((l) => l.m === "POST" && l.url.endsWith("/ig1/media")).length, 1);
});

// ---------- Lo que se le manda a cada red ----------

test("Instagram: Reel con portada, y carrusel lámina por lámina", async () => {
  const datos = base([aprobada({ comentario: "La guía: x" })]), r = red(IG_BIEN);
  await motor(datos, r).avanzar();
  const c = r.de("POST", "/ig1/media")[0].cuerpo;
  assert.equal(c.media_type, "REELS");
  assert.ok(c.video_url.includes("video-1.mp4") && c.cover_url.includes("portada-1.jpg"));
  assert.equal(datos.filas[0].enlace, "https://www.instagram.com/reel/x/");
  assert.equal(r.de("POST", "/pub9/comments")[0].cuerpo.message, "La guía: x");
  assert.ok(r.llamadas.every((l) => !l.url.includes("token-instagram")), "la credencial no va en la dirección");

  let n = 0;
  const r2 = red([["POST /media_publish", { id: "pub9" }], ["POST /ig1/media", (l) => ({ id: l.cuerpo.media_type === "CAROUSEL" ? "cont1" : "h" + ++n })], ...IG_BIEN]);
  await motor(base([aprobada({ formato: "carrusel", portada: null, archivos: [foto(1), foto(2), foto(3)] })]), r2).avanzar();
  assert.equal(r2.de("POST", "/ig1/media").find((l) => l.cuerpo.media_type === "CAROUSEL").cuerpo.children, "h1,h2,h3");
});

test("Facebook: Reel hasta 90 segundos; más largo sale como video de la página; el carrusel, con sus fotos", async () => {
  const r = red([["POST /fb1/video_reels", (l) => (l.cuerpo.upload_phase === "start" ? { video_id: "v1" } : { success: true })], ["POST rupload.facebook.com", { success: true }], ["GET /v1", (l) => (l.url.includes("permalink") ? { permalink_url: "/reel/1/" } : { status: { video_status: "upload_complete" } })]]);
  const d1 = base([aprobada({ red: "facebook" })]);
  await motor(d1, r).avanzar();
  assert.equal(d1.filas[0].enlace, "https://www.facebook.com/reel/1/");
  assert.ok(r.de("POST", "rupload")[0].cab.file_url.includes("video-1.mp4"));

  const r2 = red([["POST /fb1/videos", { id: "v2" }], ["GET /v2", { permalink_url: "/videos/2/" }]]);
  const d2 = base([aprobada({ red: "facebook", archivos: [{ ...VIDEO, duracion: 170 }] })]);
  await motor(d2, r2).avanzar();
  assert.equal(d2.filas[0].estado, "publicada");

  let n = 0;
  const r3 = red([["POST /fb1/photos", () => ({ id: "f" + ++n })], ["POST /fb1/feed", { id: "fb1_9" }], ["GET /fb1_9", { permalink_url: "https://www.facebook.com/9" }]]);
  await motor(base([aprobada({ red: "facebook", formato: "carrusel", archivos: [foto(1), foto(2)] })]), r3).avanzar();
  const feed = r3.de("POST", "/feed")[0].cuerpo;
  assert.equal(feed["attached_media[1]"], '{"media_fbid":"f2"}');
  assert.ok(r3.de("POST", "/photos").every((l) => l.cuerpo.published === "false"));
});

test("Threads: carrusel espera a que cada lámina esté lista", async () => {
  let n = 0, vueltas = 0;
  const r = red([["POST /threads_publish", { id: "t9" }], ["POST /th1/threads", (l) => ({ id: l.cuerpo.media_type === "CAROUSEL" ? "cont1" : "h" + ++n })], ["GET /h", () => ({ status: ++vueltas > 2 ? "FINISHED" : "IN_PROGRESS" })], ["GET /cont1", { status: "FINISHED" }], ["GET /t9", { permalink: "https://www.threads.com/x" }]]);
  const datos = base([aprobada({ red: "threads", formato: "carrusel", archivos: [foto(1), foto(2)] })]);
  await motor(datos, r).avanzar();
  assert.equal(datos.filas[0].estado, "publicada");
  assert.equal(n, 2, "no sube las láminas otra vez");
});

// ---------- Solo las cuentas de LoMaz Home ----------

test("solo acepta las cuentas de LoMaz Home", async () => {
  for (const si of ["Lomaz Home", "@lomazhome", "LoMaz Home"]) assert.ok(reglas.esCuentaPermitida(si), si);
  for (const no of ["Salomón Mazabell", "Century 21 Cuvik", "lomazhome.oficial", ""]) assert.ok(!reglas.esCuentaPermitida(no), no);
  const ajenas = red([["GET /oauth/access_token", { access_token: "t" }], ["GET /me/accounts", { data: [{ id: "9", name: "Otra página", access_token: "x", instagram_business_account: { id: "8", username: "otra" } }] }]]);
  assert.deepEqual(await meta.conectar(ajenas.traer, { id: "1", secreto: "s" }, "c", "https://x", reglas.esCuentaPermitida), []);
});

test("conectar: guarda página e Instagram cifrados; sin el pase o sin la galleta no hace nada", async () => {
  const datos = base([]); delete datos.con.instagram; delete datos.con.facebook;
  const r = red([["GET /oauth/access_token", { access_token: "t" }], ["GET /me/accounts", { data: [{ id: "fb1", name: "Lomaz Home", access_token: "tok-pagina", instagram_business_account: { id: "ig1", username: "lomazhome" } }] }]]);
  const d = { datos, clave: CLAVE, traer: r.traer, ahora: () => HOY, apps: { meta: { id: "1", secreto: "s" } } };
  const state = cifrado.pase({ red: "meta", uid: "sal", n: "abc" }, CLAVE, HOY);
  assert.equal(await interno.volver(d, "meta", { code: "c", state }, "otra"), "vencio");
  assert.equal(await interno.volver(d, "meta", { code: "c", state: state + "x" }, "abc"), "vencio");
  assert.equal(await interno.volver({ ...d, ahora: () => new Date(HOY.getTime() + 700000) }, "meta", { code: "c", state }, "abc"), "vencio");
  assert.equal(await interno.volver(d, "meta", { code: "c", state: cifrado.pase({ red: "meta", uid: "ang", n: "abc" }, CLAVE, HOY) }, "abc"), "sin_permiso");
  assert.equal(r.llamadas.length, 0);
  assert.equal(await interno.volver(d, "meta", { code: "c", state }, "abc"), "lista");
  assert.ok(!datos.con.facebook.credencial.includes("tok-pagina"));
  assert.equal(cifrado.descifrar(datos.con.facebook.credencial, CLAVE, "facebook"), "tok-pagina");
});

test("la credencial de Threads se renueva antes de vencer", async () => {
  const datos = base([]);
  datos.con.threads.vence_en = new Date(HOY.getTime() + 10 * 86400000).toISOString();
  const r = red([["GET /refresh_access_token", { access_token: "nuevo", expires_in: 5184000 }]]);
  assert.equal((await interno.mantener({ datos, clave: CLAVE, traer: r.traer, ahora: () => HOY })).renovadas, 1);
  assert.equal(cifrado.descifrar(datos.con.threads.credencial, CLAVE, "threads"), "nuevo");
});

// ---------- Reglas de la casa y de cada red ----------

test("las reglas de la casa frenan la aprobación", () => {
  const dice = (c) => reglas.revisar(pub(c), HOY).join(" ");
  assert.equal(dice({}), "");
  assert.match(dice({ texto: "Con Century 21 te ayudamos" }), /otra inmobiliaria/);
  assert.match(dice({ texto: "Comenta GUÍA y te la envío" }), /pide comentar/);
  assert.match(dice({ texto: "Comenta «LOCAL»" }), /pide comentar/);
  assert.equal(dice({ texto: "Si te sirvió, comenta y comparte con tu vecino" }), "");
  assert.match(dice({ texto: "Lee aquí {{ENLACE}}" }), /sin llenar/);
  assert.match(dice({ destino_url: "https://otra.com/x" }), /lomazhome\.com/);
  assert.match(dice({ portada: null }), /portada/);
  assert.match(dice({ archivos: [{ ...VIDEO, ancho: 1920, alto: 1080 }] }), /vertical/);
  assert.match(dice({ red: "threads", texto: "a".repeat(501) }), /501/);
  assert.match(dice({ red: "threads", archivos: [{ ...VIDEO, duracion: 301 }] }), /5 minutos/);
  assert.match(dice({ formato: "carrusel", archivos: [foto(1), foto(2, 1080, 1920)] }), /lámina 2/);
  assert.match(dice({ programada_para: "2027-01-15T10:00:00Z" }), /ya pasó/);
});

test("enlaces: solo lomazhome.com, con el origen marcado; los robots no suman clic", async () => {
  for (const no of ["https://lomazhome.com.malo.co/x", "http://www.lomazhome.com/", "https://a@www.lomazhome.com/", "javascript:alert(1)", "https://www.lomazhome.com:8443/"]) assert.ok(!reglas.destinoValido(no), no);
  let clics = 0;
  const fila = { destino_url: "https://www.lomazhome.com/blog/guia", red: "facebook", pieza_id: PIEZA, codigo: "abc2345" };
  const d = { datos: { clic: async () => (clics++, fila), porCodigo: async () => fila } };
  const u = new URL(await interno.enlace(d, "abc2345", "Mozilla/5.0 (iPhone)"));
  assert.equal(u.searchParams.get("utm_source"), "facebook");
  assert.equal(u.searchParams.get("utm_content"), "pub-abc2345");
  await interno.enlace(d, "abc2345", "facebookexternalhit/1.1");
  assert.equal(clics, 1);
  assert.equal(await interno.enlace(d, "../x", ""), "https://www.lomazhome.com/");
});

// ---------- Traer del Planificador ----------

test("arma las tres publicaciones con los textos del Agente y la hora de Bogotá", async () => {
  const bloques = [["instagram", "¿Vas a arrendar? Pide el doble del canon. El enlace está en el primer comentario. #Bogotá"], ["instagram_comentario", "La guía: https://www.lomazhome.com/blog/guia"], ["facebook", "Léela aquí: {{ENLACE}}"]].map(([id, texto]) => ({ id, texto }));
  const f = interno.armar({ id: PIEZA, titulo: "Reel 1 · x", fecha: "2027-01-19", hora: "18:30" }, [{ url: "https://www.lomazhome.com/blog/guia", paquete: { piezas: { [PIEZA]: { formato: "reel", secciones: [{ bloques }] } } } }], HOY);
  const por = Object.fromEntries(f.map((x) => [x.red, x]));
  assert.equal(por.instagram.programada_para, "2027-01-19T23:30:00.000Z");
  assert.equal(por.instagram.comentario, "La guía: https://www.lomazhome.com/r/" + por.instagram.codigo);
  assert.equal(por.facebook.texto, "Léela aquí: https://www.lomazhome.com/r/" + por.facebook.codigo);
  assert.ok(por.threads.texto.startsWith("¿Vas a arrendar? Pide el doble del canon."));
  assert.ok(!por.threads.texto.includes("#") && !por.threads.texto.includes("comentario"));
  assert.equal(new Set(f.map((x) => x.codigo)).size, 3);
  assert.ok(f.every((x) => x.destino_url === "https://www.lomazhome.com/blog/guia"));
});

test("traer dos veces no duplica; el archivo queda en las tres redes", async () => {
  const datos = base([]);
  datos.pieza = async () => ({ id: PIEZA, titulo: "Lista de chequeo · x", fecha: "2027-01-22", hora: null });
  datos.paquetes = async () => [];
  const a = acciones(datos);
  assert.equal((await a.traer({ pieza_id: PIEZA })).creadas, 3);
  assert.equal((await a.traer({ pieza_id: PIEZA })).creadas, 0);
  await a.archivos({ pieza_id: PIEZA, archivos: [foto(1), foto(2)] });
  assert.deepEqual(datos.filas.map((f) => [f.formato, f.archivos.length]), [["carrusel", 2], ["carrusel", 2], ["carrusel", 2]]);
  await assert.rejects(a.archivos({ pieza_id: PIEZA, archivos: [{ ...foto(1), ruta: "otra-carpeta/x.jpg" }] }), /no se reconoce/);
});

// ---------- Despliegue ----------

test("Vercel gratis admite 12 funciones: no nos pasamos", () => {
  const n = listarArchivos().filter((f) => /^api\/[^_][^/]*\.js$/.test(f)).length;
  assert.ok(n <= 12, `hay ${n} funciones en api/`);
});

test("la base de datos no deja leer credenciales ni aprobar desde el navegador", () => {
  const sql = leer("supabase/migrations/20261229_publicador.sql");
  assert.match(sql, /revoke all on public\.conexiones_redes from anon, authenticated/);
  assert.ok(!/grant[^;]*(insert|update|delete)[^;]*publicaciones_redes/i.test(sql));
  assert.ok(!/policy[^;]*for (update|delete) to authenticated using \(bucket_id = 'piezas-redes'/i.test(sql));
});
