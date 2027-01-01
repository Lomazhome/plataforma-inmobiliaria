// Las características de la ficha llegan completas a Metrocuadrado y Finca Raíz, y actualizar no borra lo que se
// puso a mano en el portal.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as MC from "../supabase/functions/metrocuadrado-integracion/caracteristicas.js";
import * as FR from "../supabase/functions/publicar-en-fincaraiz/caracteristicas.js";
import { catalogo } from "./catalogo-metrocuadrado.mjs";
import { cargarFuncion } from "./funcion-simulada.mjs";
import { leer } from "./utilidades.mjs";

const ANGELES = {
  id: 38, asesor_id: "asesor", tipo_propiedad: "apartamento", tipo_operacion: "venta", precio: 325000000, precio_admin: 395000, moneda: "COP",
  habitaciones: 3, banos: 2, garajes: 1, piso: 5, pisos_totales: null, m2_construccion: 68, m2_terreno: null, antiguedad: 20, estrato: 3, tipo_piso: "ceramica",
  acepta_mascotas: false, precio_negociable: false, deposito: false, tiene_piscina: false, num_elevadores: 0, latitud: 4.7, longitud: -74.1, direccion: "Carrera 1 # 2-3",
  metro_city_id: "1", metro_zone_id: "3", metro_sector_id: "11", metro_realestate_id: "20387-M1", fotos: ["https://f/1.jpg", "https://f/2.jpg", "https://f/3.jpg"],
  descripcion: "Pisos en cerámica con guardaescoba, calentador a gas natural y un parqueadero.",
  caracteristicas: ["Gimnasio", "Salón social", "Seguridad 24h", "Camara seguridad", "Gas natural", "Calentador agua", "Balcón", "Estudio", "Closets", "Cocina semi-integral",
    "Estufa gas", "Parqueadero cubierto", "Parqueadero visitantes", "Parqueadero privado", "Iluminacion natural", "Pet friendly", "Recien remodelado"],
};
const enviar = (p, tipo) => { const a = MC.amenidadesDe(p, tipo); return MC.filtrar({ ...a.supuestas, ...a.seguras }, catalogo(tipo)).amenidades; };

// ---------- Metrocuadrado ----------
test("Metrocuadrado: 21 Ángeles manda sus características, no solo los números", () => {
  const a = enviar(ANGELES, 1);
  const esperado = { gym: "true", communityHall: "true", surveillanceType: "24hrs", cctv: "true", gasInstallationType: "Natural", heaterType: "Gas", terraceOrBalcony: "Balcón",
    studyOrLibrary: "true", stoveType: "Gas", coveredGarage: "true", parkingType: "Cubierto", visitorParkingLot: "true", garageType: "Propio", petsAllowed: "true",
    flooringType: "Cerámica", floorNumber: "5", rooms: "3", bathrooms: "2", garages: "1", builtArea: "68", area: "68", builtTime: "Entre 10 y 20 años", inBuilding: "true" };
  for (const [k, v] of Object.entries(esperado)) assert.equal(a[k], v, k);
  for (const k of ["wardrobes", "lifts", "elevator", "fullKitchen"]) assert.ok(!(k in a), k + " no está en la ficha: no se inventa");
});

test("Metrocuadrado: ninguna ficha manda algo que el catálogo de su tipo no acepte", () => {
  const html = leer("agregar-propiedad.html");
  const casillas = [...html.matchAll(/name="char" value="([^"]+)"/g)].map((x) => x[1]);
  assert.ok(casillas.length > 130);
  for (const tipo of [1, 2, 8, 14, 15]) {
    const reglas = new Map(catalogo(tipo).map((x) => [x.amenity, x.restrictions]));
    const a = enviar({ ...ANGELES, m2_terreno: 100, pisos_totales: 2, deposito: true, caracteristicas: casillas }, tipo);
    assert.ok(Object.keys(a).length > 8);
    for (const [k, v] of Object.entries(a)) {
      assert.ok(reglas.has(k), tipo + " " + k);
      if (/[a-z]\|/i.test(reglas.get(k))) assert.ok(reglas.get(k).split("|").includes(v), tipo + " " + k + "=" + v);
    }
  }
});

test("todas las claves del mapa de Metrocuadrado existen en algún tipo de inmueble", () => {
  const todas = new Set([1, 2, 8, 14, 15].flatMap((t) => catalogo(t).map((x) => x.amenity)));
  const casillas = [...leer("agregar-propiedad.html").matchAll(/name="char" value="([^"]+)"/g)].map((x) => x[1]);
  for (const c of casillas) for (const k of Object.keys(MC.amenidadesDe({ caracteristicas: [c] }, 0).seguras)) assert.ok(todas.has(k), c + " -> " + k);
});

test("Metrocuadrado: casa, bodega y lote con sus propias áreas; datos vacíos o malos no se mandan", () => {
  const casa = enviar({ tipo_propiedad: "casa", habitaciones: 6, banos: 7, garajes: 12, m2_construccion: "743.89", m2_terreno: "1042", antiguedad: 2, pisos_totales: 7,
    caracteristicas: ["Patio", "Jardín", "Vestier", "Pisos en porcelanato", "Terraza", "Balcón"] }, 2);
  assert.equal(casa.lotArea, "1042");
  assert.equal(casa.builtArea, "743.89");
  assert.equal(casa["walking-closet"], "true");
  assert.equal(casa.flooringType, "Porcelanato");
  assert.equal(casa.terraceOrBalcony, "Terraza");
  assert.ok(!("levels" in casa), "7 niveles se pasa del tope del portal");
  assert.ok(!("inBuilding" in casa));
  const bodega = enviar({ m2_construccion: 386, antiguedad: 0, banos: 0, garajes: 0, caracteristicas: ["Acceso para camiones", "Cerca de hospitales", "Zona comercial"] }, 8);
  assert.deepEqual([bodega.truckAccess, bodega.nearHospitals, bodega.shoppingZone, bodega.area], ["true", "true", "true", "386"]);
  assert.ok(!("residentialZone" in bodega) && !("petsAllowed" in bodega));
  const raro = enviar({ m2_construccion: 35, m2_terreno: -6, habitaciones: null, banos: null, antiguedad: null, caracteristicas: null, amenidades: '["Gimnasio"]', tipo_piso: "" }, 14);
  assert.equal(raro.area, "35");
  assert.equal(raro.gym, "true");
  assert.ok(!("rooms" in raro) && !("builtTime" in raro) && !("flooringType" in raro));
});

test("Metrocuadrado: actualizar conserva lo puesto a mano y quita lo que se desmarcó en la ficha", () => {
  const actuales = { gym: "true", pool: "true", suitableForChildren: "true", nearHospitals: "true", wardrobes: "3", petsAllowed: "false", residentialZone: "true", negotiable: "false" };
  const previas = ["pool=true", "gym=true", "petsAllowed=false", "residentialZone=true", "negotiable=false"];
  const r = MC.combinar(MC.amenidadesDe(ANGELES, 1), actuales, previas);
  assert.equal(r.amenidades.petsAllowed, "true", "manda la ficha");
  assert.ok(!("pool" in r.amenidades), "la piscina la puso LoMaz Home y ya no está en la ficha");
  assert.deepEqual([r.amenidades.suitableForChildren, r.amenidades.nearHospitals, r.amenidades.wardrobes], ["true", "true", "3"]);
  assert.deepEqual(r.conservadas.sort(), ["nearHospitals", "suitableForChildren", "wardrobes"]);
});

test("Metrocuadrado: la antigüedad en 0 de la ficha no pisa la que se corrigió en el portal", () => {
  const p = { ...ANGELES, antiguedad: 0, garajes: 0 };
  assert.equal(MC.combinar(MC.amenidadesDe(p, 1), { builtTime: "Más de 20 años", garages: "2" }, []).amenidades.builtTime, "Más de 20 años");
  assert.equal(MC.combinar(MC.amenidadesDe(p, 1), { garages: "2" }, []).amenidades.garages, "2");
  assert.equal(MC.combinar(MC.amenidadesDe(p, 1), {}, []).amenidades.builtTime, "Entre 0 y 5 años");
});

test("Metrocuadrado: entiende el aviso en varias formas y, si no lo entiende, lo dice", () => {
  const c = catalogo(1), bien = { gym: "true", surveillanceType: "24hrs", floorNumber: "5" };
  assert.deepEqual(MC.leerAviso({ data: { amenities: { gym: true, surveillanceType: "24hrs", floorNumber: 5, rooms: null } } }, c), bien);
  assert.deepEqual(MC.leerAviso([{ amenities: [{ amenity: "gym", value: "Sí" }, { key: "surveillanceType", value: "24hrs" }, { name: "floorNumber", value: "5.0" }] }], c), bien);
  assert.deepEqual(MC.leerAviso({ amenities: { conGimnasio: 1, tipoVigilancia: "24HRS", floorNumber: "5", otraCosa: "x" } }, c), bien);
  for (const x of [null, "", {}, [], { error: "no" }, { amenities: {} }, { amenities: { desconocida: 1 } }]) assert.equal(MC.leerAviso(x, c), null);
});

test("los envíos de las últimas 24 horas cuentan como propios (el portal tarda en aplicar los cambios)", () => {
  const hoy = Date.parse("2026-12-30T12:00:00Z"), f = (h, e) => ({ creado_en: new Date(hoy - h * 36e5).toISOString(), enviado: e });
  assert.deepEqual(MC.previasDe([f(1, ["a"]), f(2, ["b"]), f(50, ["c"])], hoy), ["a", "b"]);
  assert.deepEqual(FR.previasDe([f(90, [1]), f(99, [2])], hoy), [1]);
  assert.equal(MC.previasDe([f(1, null)], hoy), null);
  assert.equal(FR.previasDe(null), null);
});

// ---------- Finca Raíz ----------
test("Finca Raíz: códigos corregidos y casillas nuevas", () => {
  const cat = (...c) => FR.mapCategorias({ caracteristicas: c });
  assert.deepEqual(cat("Senderos ecológicos"), [249]);
  assert.deepEqual(cat("Calentador agua"), [128]);
  assert.deepEqual(cat("Elevador de carga"), [], "no existe en Finca Raíz");
  assert.deepEqual(cat("Conjunto cerrado", "Shut de basuras", "Cerca de parques", "Zonas verdes"), [12, 107, 142, 222]);
  assert.deepEqual(FR.mapCategorias({}), []);
});

test("Finca Raíz: conserva lo puesto a mano, corrige los códigos viejos y no repite equivalentes", () => {
  const p = { caracteristicas: ["Calentador agua", "Camara seguridad"] };
  const r = FR.combinar(FR.mapCategorias(p), [116, 297, 141, 9999], FR.categoriasAntiguas(p));
  assert.deepEqual(r, { categorias: [117, 128, 141], conservadas: [141] });
});

test("Finca Raíz: topes del portal", () => {
  assert.deepEqual([FR.tope(12, 10, 11), FR.tope(17, 16, 18), FR.tope(3, 16, 18), FR.tope(null, 9, 10), FR.tope(-2, 9, 10)], [11, 18, 3, 0, 0]);
});

test("Finca Raíz: lee las categorías del aviso o avisa que no pudo", () => {
  assert.deepEqual(FR.leerCategorias({ categories: [13, "20", { id: 5 }] }), [13, 20, 5]);
  for (const x of [null, {}, { detail: "No encontrado." }, { categories: ["x"] }]) assert.equal(FR.leerCategorias(x), null);
});

// ---------- Las funciones completas, con portales de mentira ----------
function mundoMC(op = {}) {
  // La consulta real no trae características; lo puesto a mano se guardó antes en portal_envios.
  const m = { aviso: { id: "20387-M1", priceAdmin: "395000", publicationState: "P" }, puts: [], posts: [],
    envios: op.sinManual ? [] : [{ enviado: null, antes: { amenities: { suitableForChildren: "true", wardrobes: "3" } }, creado_en: "2026-12-30T00:00:00Z" }] };
  const tablas = {
    configuracion_portales: () => ({ activo: true, ambiente: "prod", username: "u", password: "p", identification: "n" }),
    metro_tokens: () => ({ token: "vigente", expires_at: new Date(Date.now() + 36e5).toISOString() }),
    propiedades: () => ({ ...ANGELES, ...op.ficha }),
    metro_publish_tickets: () => ({ ticket: "t", property_id: 38, user_id: "asesor" }),
  };
  const cliente = () => ({
    auth: { getUser: async () => ({ data: { user: { id: op.usuario || "asesor" } } }) },
    from: (t) => {
      let soloManual = false;
      const q = { then: (ok) => Promise.resolve({ data: t === "portal_envios" ? m.envios.slice().reverse().filter((x) => !soloManual || (x.antes && x.antes.amenities)) : null, error: null }).then(ok) };
      q.not = () => { soloManual = true; return q; };
      for (const k of ["select", "eq", "gte", "order", "limit", "update", "upsert"]) q[k] = () => q;
      q.insert = async (d) => { m.envios.push({ ...structuredClone(d), creado_en: new Date().toISOString() }); return { error: null }; };
      q.single = q.maybeSingle = async () => ({ data: tablas[t] ? tablas[t]() : null, error: null });
      return q;
    },
  });
  const red = async (u, o) => {
    if (u.includes("/rest-catalogue/amenities/")) return op.sinCatalogo ? { status: 500, json: "error" } : { json: catalogo(Number(u.match(/realEstateType=(\d+)/)[1])) };
    if (u.endsWith("/realestate/20387-M1")) return op.ilegible ? { status: 404, json: { message: "x" } } : { json: m.aviso };
    if (u.endsWith("/realestate/update")) { m.puts.push(o.body); return { json: { transactionId: "tx" } }; }
    if (u.endsWith("/realestate/publish")) { m.posts.push(o.body); return { json: { transactionId: "tx" } }; }
    if (u.includes("/transactions/")) return { json: op.rechaza ? { code: 400, messageList: [{ message: "dato no valido" }] } : { code: 200, resourceId: "20387-M1" } };
    throw new Error("dirección inesperada " + u);
  };
  m.abrir = async () => { m.llamar = await cargarFuncion("metrocuadrado-integracion", { secretos: { METRO_XAPIKEY_PROD: "k" }, red, cliente }); return m; };
  m.actualizar = () => m.llamar("/update", { propertyId: 38 }, { "x-user-token": "x" });
  return m;
}

test("función de Metrocuadrado: actualizar suma la ficha, conserva lo manual y no crea otro aviso", async () => {
  const m = await mundoMC().abrir();
  const r = await m.actualizar();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(m.posts.length, 0);
  const e = m.puts[0];
  assert.equal(e.realEstateId, "20387-M1");
  assert.equal(e.price, "325000000");
  assert.equal(e.amenities.suitableForChildren, "true");
  assert.equal(e.amenities.cctv, "true");
  assert.equal(e.amenities.petsAllowed, "true");
  assert.equal(e.amenities.wardrobes, "3");
  assert.deepEqual(r.json.conservadas, ["suitableForChildren", "wardrobes"]);
  assert.equal(m.envios[1].antes.priceAdmin, "395000", "queda la copia de cómo estaba");
  // Segunda vez: sigue igual, y al desmarcar «Gimnasio» en la ficha se va del aviso sin llevarse lo manual.
  const f = ANGELES.caracteristicas;
  try {
    ANGELES.caracteristicas = f.filter((x) => x !== "Gimnasio");
    await m.actualizar();
  } finally { ANGELES.caracteristicas = f; }
  assert.ok(!("gym" in m.puts[1].amenities));
  assert.equal(m.puts[1].amenities.suitableForChildren, "true");
});

test("función de Metrocuadrado: la administración y el video del aviso no se pierden si la ficha no los trae", async () => {
  const m = await mundoMC({ ficha: { precio_admin: 0 } }).abrir();
  m.aviso.priceAdmin = "10000"; m.aviso.video = "https://youtu.be/x";
  await m.actualizar();
  assert.deepEqual([m.puts[0].administration, m.puts[0].video], ["10000", "https://youtu.be/x"]);
});

test("función de Metrocuadrado: sin el catálogo no envía nada; sin copia de lo manual envía lo de la ficha", async () => {
  const m = await mundoMC({ sinCatalogo: true }).abrir(), r = await m.actualizar();
  assert.ok(r.status >= 500, JSON.stringify(r.json));
  assert.match(r.json.error, /no se envio nada/);
  assert.equal(m.puts.length, 0);
  const n = await mundoMC({ ilegible: true, sinManual: true }).abrir();
  assert.equal((await n.actualizar()).status, 200);
  assert.equal(n.puts[0].amenities.gym, "true");
});

test("función de Metrocuadrado: un rechazo que llega después se muestra como error y no queda anotado como enviado", async () => {
  const m = await mundoMC({ rechaza: true }).abrir(), r = await m.actualizar();
  assert.equal(r.status, 422);
  assert.match(r.json.error, /dato no valido/);
  assert.equal(m.envios.length, 1, "solo sigue la copia de lo manual");
});

test("función de Metrocuadrado: otra persona no puede actualizar, y publicar manda las características", async () => {
  const otro = await mundoMC({ usuario: "otro" }).abrir();
  assert.equal((await otro.actualizar()).status, 403);
  const m = await mundoMC().abrir();
  const r = await m.llamar("/publish", { propertyId: 38, ticket: "t" });
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(m.posts[0].amenities.gym, "true");
});

async function mundoFR(op = {}) {
  // Hoy la consulta de un aviso en Finca Raíz responde 500: lo puesto a mano sale de portal_envios.
  const m = { aviso: null, patch: [], envios: op.sinManual ? [] : [{ enviado: null, antes: { categories: [103, 116, 140, 297] }, creado_en: "2026-12-30T00:00:00Z" }] };
  const id = "14a48e93-17fe-49ae-87dd-b6b50ddc6745";
  const red = async (u, o) => {
    if (u.includes("/rest/v1/portal_envios")) {
      if (o.method === "POST") { m.envios.push({ ...o.body, creado_en: new Date().toISOString() }); return { status: 201, json: "" + "{}" }; }
      return { json: m.envios.slice().reverse().filter((x) => !u.includes("antes->categories") || (x.antes && x.antes.categories)) };
    }
    if (u.includes("/listing/" + id)) { m.cookie = o.headers.Cookie; return m.aviso ? { json: m.aviso } : { status: 500, json: "<h1>Server Error (500)</h1>" }; }
    if (u.endsWith("/listing") && o.method === "PATCH") { m.patch.push(o.body[0]); return { json: { task: { id: "t1" } } }; }
    if (u.includes("/task/")) return { json: { task: { status: "COMPLETED", content: [{ listing_id: id, status: "COMPLETED" }] } } };
    if (u.includes("/agent")) return { json: [{ id: 7, email: "a@b.co", phone: "1" }] };
    throw new Error("dirección inesperada " + u);
  };
  const llamar = await cargarFuncion("publicar-en-fincaraiz", { secretos: { FINCARAIZ_API_KEY_PROD: "k", FINCARAIZ_API_URL_PROD: "https://fr", FINCARAIZ_CLIENT_ID_PROD: "c", SUPABASE_URL: "https://bd", SUPABASE_SERVICE_ROLE_KEY: "s" }, red });
  m.actualizar = (p = ANGELES) => llamar("", { accion: "actualizar", propiedad: p, listing_id: id, omitir_fotos: true });
  return m;
}

test("función de Finca Raíz: actualizar conserva lo manual, corrige «Caldera» y no toca fotos ni moneda", async () => {
  const m = await mundoFR(), r = await m.actualizar();
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  const e = m.patch[0];
  assert.ok(e.categories.includes(140), "colegios cerca, puesto a mano");
  assert.ok(e.categories.includes(128) && !e.categories.includes(116));
  assert.ok(e.categories.includes(117) && !e.categories.includes(297));
  assert.equal(e.currency, 4);
  assert.equal(e.price, 325000000);
  assert.ok(!("photos" in e) && !("condition" in e));
  assert.deepEqual(r.json.conservadas, [140]);
  assert.match(m.cookie, /^client_id=c$/);
  await m.actualizar({ ...ANGELES, caracteristicas: ["Balcón"] });
  assert.deepEqual(m.patch[1].categories, [4, 32, 140]);
});

test("función de Finca Raíz: sin características no manda la lista vacía, y respeta los topes", async () => {
  const m = await mundoFR({ sinManual: true }), r = await m.actualizar({ ...ANGELES, caracteristicas: [], tipo_piso: null, antiguedad: 0, garajes: 12, piso: 17, tipo_propiedad: "lote", m2_terreno: 736 });
  assert.equal(r.json.ok, true);
  const e = m.patch[0];
  assert.ok(!("categories" in e) && !("age" in e));
  assert.deepEqual([e.garages, e.floor, e.land_area], [11, 18, 736]);
});

// ---------- Panel ----------
test("panel: sin casillas repetidas, y las nuevas llegan al menos a un portal", () => {
  const html = leer("agregar-propiedad.html"), casillas = [...html.matchAll(/name="char" value="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(new Set(casillas).size, casillas.length);
  for (const c of ["Apto para niños", "Extractor", "Recepción o lobby", "Cerca de hospitales", "Conjunto cerrado", "Zonas verdes", "Sobre vía secundaria", "Shut de basuras", "Vista exterior",
    "Cerca eléctrica", "Acceso para camiones", "Lote vacío"]) {
    assert.ok(casillas.includes(c), c);
    assert.ok(Object.keys(MC.amenidadesDe({ caracteristicas: [c] }, 0).seguras).length || FR.mapCategorias({ caracteristicas: [c] }).length, c);
  }
  assert.match(html, /__charSet\("Conjunto cerrado", u\.value==="si"\)/);
});
