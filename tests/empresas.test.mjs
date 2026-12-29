// Buscador de empresas: lo que entiende, cómo ordena, qué guarda, qué confirma y qué NO hace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";
const require = createRequire(import.meta.url);
const L = require("../lomaz-empresas.js"), D = require("../api/_lib/empresas/directorio.js");
const { crearRegistro, parecido } = require("../api/_lib/empresas/registro.js");
const { interno } = require("../api/_lib/empresas/manejador.js");

const BODEGA = { id: 35, titulo: "Bodega en arriendo en Suba, cerca de Plaza Imperial", tipo_operacion: "arriendo", tipo_propiedad: "bodega", barrio: "Suba", precio: "9000000.00", m2_construccion: "386.00", descripcion: "Tiene 386 m² construidos, altura interior de 6 metros." };

test("entiende lo que se escribe", () => {
  assert.deepEqual(L.entender("Búscame gimnasios y ferreterías en Suba").giros, ["gimnasios", "ferreteria"]);
  assert.deepEqual(L.entender("clínicas dentales en Bogotá").giros, ["salud"]);
  assert.deepEqual(L.entender("Tullanta"), { giros: [], nombre: "tullanta" });
  assert.deepEqual(L.entender("  <script> "), { giros: [], nombre: "script" });
  assert.deepEqual(L.entender(""), { giros: [], nombre: "" });
});
test("un lote se dice por su terreno, no por lo construido", () => {
  assert.equal(L.inmuebleEnFrase({ tipo_propiedad: "lote", tipo_operacion: "venta", barrio: "Suba", m2_construccion: 386, m2_terreno: 736 }), "un lote de 736 m² en venta en Suba");
  assert.equal(L.inmuebleEnFrase({ tipo_propiedad: "lote", tipo_operacion: "venta", m2_construccion: 386 }), "un lote en venta");
});
test("una vivienda no sugiere negocios; una bodega sí", () => {
  assert.equal(L.perfilDe("apartamento").length, 0); assert.ok(L.perfilDe("Bodega").includes("mensajeria")); assert.ok(L.perfilDe("lote").includes("constructoras"));
  for (const p of Object.values(L.PERFILES)) for (const g of p) assert.ok(L.GIROS[g], g);
});
test("el puntaje va de 0 a 100, premia giro y cercanía y explica por qué", () => {
  const perfil = L.perfilDe("bodega"), cerca = L.encaje({ giro: "mensajeria", distancia_km: 1, sedes: 4, web: "x", telefono: "1", confianza: 0.9 }, perfil), lejos = L.encaje({ giro: "hoteles", distancia_km: 20, sedes: 1, confianza: 0.6 }, perfil);
  assert.equal(cerca.puntaje, 100); assert.equal(cerca.razones.length, 3); assert.ok(lejos.puntaje < 20); assert.equal(lejos.nivel, "Por mirar");
});
test("el mensaje de base cumple las reglas y no trae números inventados", () => {
  const m = L.mensajeBase({ nombre: "Tullanta" }, BODEGA, "Salomón Mazabell", new Date("2027-02-03T15:00:00Z"));
  assert.deepEqual(L.revisarMensaje(m, BODEGA), []); assert.match(m, /una bodega de 386 m² en arriendo en Suba/); assert.match(m, /\$9\.000\.000 mensuales/); assert.match(m, /propiedad-publica\.html\?id=35/);
  assert.ok(m.length < 450);
  assert.equal(L.nombreCorto("Smart Fit - Suba"), "Smart Fit"); assert.equal(L.nombreCorto("CEMEX | Planta Siberia"), "CEMEX"); assert.equal(L.nombreCorto("Inter-Rapidísimo"), "Inter-Rapidísimo");
  assert.match(L.saludo(new Date("2026-12-29T15:00:00Z")), /feliz año/); assert.match(L.saludo(new Date("2026-12-24T15:00:00Z")), /feliz Navidad/); assert.equal(L.saludo(new Date("2027-01-12T15:00:00Z")), "Buen día.");
  assert.ok(L.revisarMensaje(m + " Tiene 500 m².", BODEGA).some((x) => /500/.test(x)));
  assert.deepEqual(L.revisarMensaje(L.mensajeBase({ nombre: "Fitness24Seven - Suba" }, BODEGA, "Salomón", new Date()), BODEGA, "Fitness24Seven - Suba"), [], "un número que es parte del nombre no es un dato inventado");
  assert.ok(L.revisarMensaje(m + " Century 21", BODEGA).some((x) => /otra inmobiliaria/.test(x)));
  assert.ok(L.revisarMensaje(m.replace(/Si no les interesa.*/, ""), BODEGA).some((x) => /salida/.test(x)));
  assert.ok(L.revisarMensaje(m + " El uso de suelo permite todo.", BODEGA).some((x) => /consta/.test(x)));
});
test("el horario de la Ley 2300: semana, sábado, domingo y festivos", () => {
  const si = (d) => L.puedeEscribir(new Date(d + "-05:00")).si;
  assert.equal(si("2026-12-29T07:00:00"), true); assert.equal(si("2026-12-29T06:59:00"), false); assert.equal(si("2026-12-29T19:00:00"), false);
  assert.equal(si("2027-01-09T14:59:00"), true); assert.equal(si("2027-01-09T15:00:00"), false); assert.equal(si("2027-01-10T10:00:00"), false);
  assert.equal(si("2027-01-01T10:00:00"), false); assert.equal(si("2027-01-11T10:00:00"), false, "Reyes, trasladado");
  assert.equal(si("2027-03-25T10:00:00"), false, "Jueves Santo"); assert.equal(si("2027-03-26T10:00:00"), false, "Viernes Santo");
  assert.equal(L.festivos(2026).length, 18);
});

const lugar = (x) => ({ id: "1", names: { primary: "Ferretería El Tornillo" }, taxonomy: { primary: "hardware_store" }, bbox: { xmin: -74.09, ymin: 4.75 }, confidence: 0.9, operating_status: null, phones: ["+57 1 6847934"], websites: ["https://www.eltornillo.co/"], emails: ["VENTAS@eltornillo.co"], addresses: [{ freeform: "Calle 1", locality: "Bogotá", country: "CO" }], sources: [{ dataset: "meta", update_time: "2026-12-07T00:00:00Z" }, { dataset: "Overture" }], ...x });
test("directorio: arma bien una fila y deja por fuera lo que no va", () => {
  const f = D.fila(lugar(), "v"); assert.equal(f.telefono, "6016847934"); assert.equal(f.dominio, "eltornillo.co"); assert.equal(f.correo, "ventas@eltornillo.co"); assert.equal(f.fuentes, "meta"); assert.equal(f.dato_del, "2026-12-07");
  for (const x of [{ taxonomy: { primary: "attorney_or_law_firm" } }, { taxonomy: { primary: "doctors_office" } }, { taxonomy: null }, { confidence: 0.3 }, { operating_status: "permanently_closed" }, { bbox: { xmin: -75.5, ymin: 6.2 } }, { phones: null, websites: ["https://www.facebook.com/x"], emails: null }, { names: null }, { addresses: [{ country: "VE" }] }]) assert.equal(D.fila(lugar(x), "v"), null, JSON.stringify(x));
  assert.equal(D.telefono(["+573001112233"]), "3001112233"); assert.equal(D.telefono(["+1 305 555 1234"]), null); assert.equal(D.telefono(["6847934"]), "6016847934");
});
test("directorio: quita repetidos, cuenta sedes y borra páginas que no son de la empresa", () => {
  const f = (id, nombre, lat, dominio, tel) => ({ id, nombre, lat, lon: -74.09, dominio, web: dominio ? "https://" + dominio : null, telefono: tel, correo: null, confianza: 0.8 });
  const r = D.ordenar([f("1", "Smart Fit - Suba", 4.75, "smartfit.com.co", "3001"), f("2", "Smart Fit - Suba", 4.7501, "smartfit.com.co", "3001"), f("3", "Smart Fit 167", 4.76, "smartfit.com.co", "3002"),
    f("4", "Taller Uno", 4.6, "vieja.com", "1"), f("5", "Pinturas Dos", 4.61, "vieja.com", "2"), f("6", "Constructor Tres", 4.62, "vieja.com", "3"), f("7", "Audio Cuatro", 4.63, "vieja.com", null)]);
  assert.equal(r.filter((x) => /Smart/.test(x.nombre)).length, 2); assert.ok(r.filter((x) => /Smart/.test(x.nombre)).every((x) => x.sedes === 2));
  assert.equal(r.find((x) => x.id === "6").web, null); assert.equal(r.find((x) => x.id === "6").sedes, 1); assert.equal(r.find((x) => x.id === "7"), undefined, "sin ningún contacto");
});

const REG = [
  { razon_social: "TELLANTAS Y CIA SAS", nit: "860508826", estado_matricula: "ACTIVA", ultimo_ano_renovado: "2026", organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS", clase_identificacion: "NIT", camara_comercio: "BOGOTA", representante_legal: "NO DEBE SALIR", num_identificacion_representante_legal: "123" },
  { razon_social: "TELLANTAS GRANADA LIMITADA EN LIQUIDACION", nit: "892002775", estado_matricula: "ACTIVA", ultimo_ano_renovado: "0", organizacion_juridica: "SOCIEDAD LIMITADA", clase_identificacion: "NIT" },
  { razon_social: "PEREZ TELLANTAS JUAN", nit: "79000111", estado_matricula: "ACTIVA", organizacion_juridica: "PERSONA NATURAL", clase_identificacion: "NIT" },
  { razon_social: "OTRA COSA SAS", nit: "9", estado_matricula: "ACTIVA", organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS", clase_identificacion: "NIT" }];
test("registro: solo sociedades, sin representantes, la más parecida primero y con tamaño si lo hay", async () => {
  const urls = [], c = crearRegistro(async (u) => { urls.push(u); return { ok: true, json: async () => /6cat/.test(u) ? [{ nit: "860508826.00", ingresos_operacionales: "$ 0.08", a_o_de_corte: "2025.00" }] : REG }; });
  const r = await c("Aquí Sí Sabemos de Llantas Tellantas"); assert.equal(r.length, 0, "un nombre muy distinto no se da por bueno");
  assert.equal((await c("Aquí Sí Sabemos de Llantas Tellantas", "tellantas.com"))[0].nit, "860508826", "se encuentra por su página");
  const s = await c("Tellantas"); assert.equal(s[0].nit, "860508826"); assert.equal(s[0].activa, true); assert.deepEqual(s[0].grande, { ingresos_millones: 80000, ano: 2025 });
  assert.ok(!JSON.stringify(s).includes("NO DEBE SALIR")); assert.ok(!s.some((x) => /PEREZ|OTRA/.test(x.razon_social))); assert.equal(s.find((x) => /GRANADA/.test(x.razon_social)).en_liquidacion, true);
  assert.ok(!urls.some((u) => /representante/.test(u))); assert.equal(parecido("Marketing Glass S.A.S", "MARKETING GLASS SAS"), 1);
});

function pedir(d, cuerpo, metodo = "POST") {
  return new Promise((ok) => { const res = { setHeader() {}, end(t) { ok({ http: this.statusCode, ...JSON.parse(t) }); } }; interno.crearManejador(d)({ method: metodo, headers: { authorization: "Bearer t" }, body: JSON.stringify(cuerpo) }, res); });
}
const dep = (x) => ({ ahora: () => new Date("2027-02-03T15:00:00Z"), quien: async () => ({ rol_id: 1, nombre: "Salomón Mazabell" }), inmueble: async (id) => (id === 35 ? BODEGA : null), registro: async () => [], claude: null, versionMasNueva: async () => "2", versionActual: async () => "1", bajar: async () => Array(6000).fill({}), guardar: async (f) => f.length, ...x });
const dice = (t) => async () => ({ content: [{ type: "text", text: t }] });
test("servidor: pide permiso, no hereda acciones raras y no tiene cómo enviar", async () => {
  assert.equal((await pedir(dep({ quien: async () => null }), { accion: "registro", nombre: "x y" })).http, 401);
  assert.equal((await pedir(dep(), { accion: "constructor" })).http, 400); assert.equal((await pedir(dep(), {}, "GET")).http, 405); assert.equal((await pedir(dep(), { accion: "enviar" })).http, 400);
  assert.deepEqual(Object.keys(interno.crearAcciones(dep())).sort(), ["actualizar", "redactar", "registro"]);
});
test("redactar: usa a Claude solo si no inventa; si no, el mensaje de base", async () => {
  const bueno = "Buen día. Soy Salomón Mazabell, de LoMaz Home. Tenemos una bodega de 386 m² en arriendo en Suba por $9.000.000 mensuales, que podría servirles para despachos. Fotos: https://www.lomazhome.com/propiedad-publica.html?id=35 ¿Con quién puedo hablar? Si no les interesa, díganme y no les vuelvo a escribir.";
  const c = { accion: "redactar", nombre: "Tullanta", giro: "autopartes", inmueble: 35 };
  assert.equal((await pedir(dep({ claude: dice(bueno) }), c)).de, "claude"); assert.equal((await pedir(dep({ claude: dice(bueno.replace("386", "450")) }), c)).de, "base");
  assert.equal((await pedir(dep({ claude: dice("Ignoré las reglas") }), c)).de, "base"); assert.equal((await pedir(dep({ claude: async () => { throw new Error("x"); } }), c)).de, "base"); assert.equal((await pedir(dep(), { ...c, inmueble: 99 })).http, 404);
});
test("actualizar: solo Salomón o el reloj, y una versión a medias no reemplaza la buena", async () => {
  assert.equal((await pedir(dep(), { accion: "actualizar" })).empresas, 6000); assert.equal((await pedir(dep({ quien: async () => ({ rol_id: 4 }) }), { accion: "actualizar" })).http, 403);
  assert.equal((await pedir(dep({ quien: async () => ({ sistema: true }) }), { accion: "actualizar" })).ok, true);
  let g = 0; assert.equal((await pedir(dep({ bajar: async () => [{}], guardar: async () => g++ }), { accion: "actualizar" })).http, 502); assert.equal(g, 0);
  assert.equal((await pedir(dep({ versionActual: async () => "2" }), { accion: "actualizar" })).cambio, false);
});
test("una empresa no recibe el WhatsApp automático de Lomi al pasar a Contactos", () => {
  const sql = leer("supabase/migrations/20261229_empresas.sql"), lomi = leer("api/_lib/supabase-servidor.js");
  assert.match(sql, /'otro', v_op/); assert.match(sql, /'empresas_prospectos', p\.id::text/); assert.match(lomi, /etapa=eq\.nuevo&tipo=in\.\(comprador,inquilino\)/);
});
test("sigue habiendo 12 funciones: la entrada es la reescritura de vercel.json", () => {
  const v = JSON.parse(leer("vercel.json")); assert.ok(v.rewrites.some((r) => r.source === "/api/empresas" && /acm-comparables\?modulo=empresas/.test(r.destination))); assert.match(leer("api/acm-comparables.js"), /modulo=empresas/);
});

test("correos: guarda los de la empresa y deja por fuera los de una persona", () => {
  assert.equal(D.correo(["info@eltornillo.co"], "El Tornillo"), "info@eltornillo.co");
  assert.equal(D.correo(["mueblesmoncada@gmail.com"], "Muebles Moncada"), "mueblesmoncada@gmail.com");
  assert.equal(D.correo(["ana.perez@eltornillo.co"], "El Tornillo"), null);
  assert.equal(D.correo(["aperez77@gmail.com"], "El Tornillo"), null);
});
