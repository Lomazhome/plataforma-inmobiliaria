// Características de la ficha de LoMaz Home -> «amenities» de Metrocuadrado.
// Sin red ni base de datos, para poder probarlo en tests/caracteristicas-portales.test.mjs.
//
// Reglas:
//  - Solo se manda lo que dice la ficha. Lo que la ficha no aclara (p. ej. cuántos ascensores) no se inventa.
//  - Cada tipo de inmueble admite unas características distintas: manda el catálogo oficial de Metrocuadrado
//    (GET /rest-catalogue/amenities/?realEstateType=N), que se aplica en filtrar().
//  - Al actualizar, Metrocuadrado reemplaza TODO lo del aviso. Por eso combinar() suma a la ficha lo que se puso
//    a mano en el portal (guardado en portal_envios) y solo quita lo que LoMaz Home había enviado y ya no está en la ficha.

export function norm(s) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function lista(v) {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== "string" || !v.trim()) return [];
  if (v.trim().charAt(0) === "[") { try { return lista(JSON.parse(v)); } catch (_e) { /* no era JSON */ } }
  return v.split(",");
}
export function caracteristicasDe(p) {
  return new Set([...lista(p.caracteristicas), ...lista(p.amenidades)].map(norm).filter(Boolean));
}

const SI = "true";
// Casilla del panel -> característica(s) de Metrocuadrado. Si un tipo de inmueble no admite alguna, filtrar() la quita.
const MAPA = {
  "piscina": { pool: SI }, "piscina climatizada": { pool: SI }, "piscina privada": { pool: SI },
  "jacuzzi": { jacuzzi: SI }, "sauna": { sauna: SI }, "gimnasio": { gym: SI },
  "cancha de tenis": { tennisCourt: SI }, "cancha futbol": { soccerField: SI }, "cancha squash": { squashCourt: SI },
  "cancha de baloncesto": { basketballCourt: SI },
  "juegos infantiles": { childrenArea: SI }, "parque infantil": { childrenArea: SI },
  "salon comunal": { communityHall: SI }, "salon social": { communityHall: SI },
  "zona bbq": { bbqArea: SI }, "terraza bbq": { bbqArea: SI },
  "senderos ecologicos": { ecologicalPaths: SI }, "zonas verdes": { greenArea: SI },
  "porteria 24h": { gateHouse: SI, surveillance: SI, surveillanceType: "24hrs" }, "conserjeria": { gateHouse: SI },
  "recepcion o lobby": { receptionLobby: SI },
  "seguridad 24h": { surveillance: SI, surveillanceType: "24hrs" }, "vigilancia privada": { surveillance: SI },
  "camara seguridad": { cctv: SI }, "control acceso": { accessWithCardsOrDevices: SI }, "alarma": { alarm: SI },
  "citofono": { cytophone: SI }, "porton electrico": { electricDoor: SI }, "puerta blindada": { securityDoors: SI },
  "cuarto de escoltas": { bodyguardRoom: SI }, "detector de humo": { smokeDetection: SI }, "detector incendio": { fireAlarm: SI },
  "ascensor": { elevator: SI }, "gas natural": { gasInstallationType: "Natural" },
  "aire acondicionado": { airConditioned: SI }, "calefaccion": { heater: SI }, "paneles solares": { solarEnergy: SI },
  "cisterna": { waterTanks: SI, waterTank: SI }, "tanque de agua": { waterTanks: SI, waterTank: SI },
  "planta electrica": { electricPlant: SI }, "shut de basuras": { trashShut: SI },
  "patio": { courtyard: SI }, "jardin": { garden: SI }, "estudio": { studyOrLibrary: SI },
  "cuarto servicio": { serviceRoom: SI }, "bano servicio": { serviceBathroom: SI }, "bano auxiliar": { auxiliaryBathroom: SI },
  "lavanderia": { laundryArea: SI }, "zona de ropas": { laundryArea: SI },
  "vestier": { walkingCloset: SI, "walking-closet": SI }, "hall de alcobas": { hall: SI }, "despensa": { pantry: SI },
  "cuarto util": { utilityRoom: SI }, "deposito": { utilityRoom: SI }, "bodega privada": { utilityRoom: SI },
  "cocina integral": { fullKitchen: SI }, "cocina abierta": { kitchenForm: "Abierta" }, "cocina americana": { americanKitchen: SI },
  "comedor auxiliar": { auxiliaryDinningRoom: SI }, "sala comedor": { dinningRoomType: "Sala Comedor" },
  "comedor independiente": { dinningRoomType: "Comedor Independiente" },
  "1 closet": { wardrobes: "1" }, "2 closets": { wardrobes: "2" }, "3 closets": { wardrobes: "3" }, "4 o mas closets": { wardrobes: "4" },
  "horno": { oven: SI }, "lavavajillas": { dishwasher: SI }, "extractor": { extractor: SI }, "chimenea": { chimney: SI },
  "parqueadero cubierto": { coveredGarage: SI, parkingType: "Cubierto" }, "parqueadero descubierto": { parkingType: "Descubierto" },
  "parqueadero visitantes": { visitorParkingLot: SI }, "bahias de parqueo": { parkingBays: SI },
  "vista al mar": { panoramicView: SI }, "vista a la montana": { panoramicView: SI }, "vista panoramica": { panoramicView: SI },
  "vista ciudad": { panoramicView: SI }, "vista al lago": { panoramicView: SI },
  "vista exterior": { view: "Exterior" }, "vista interior": { view: "Interior" },
  "frente parque": { nearbyPark: SI }, "esquinero": { corner: SI },
  "pet friendly": { petsAllowed: SI }, "amoblado": { furnished: SI }, "persianas": { curtainType: "Persianas" },
  "apto para ninos": { suitableForChildren: SI }, "acceso para discapacitados": { handicappedAccesible: SI },
  "duplex": { duplex: SI }, "penthouse": { penthouse: SI }, "casa campestre": { countryHouse: SI },
  "conjunto cerrado": { closedComplex: SI },
  "zona residencial": { residentialZone: SI }, "zona comercial": { shoppingZone: SI }, "zona industrial": { industrialZone: SI },
  "zona campestre": { ruralZone: SI },
  "sobre via principal": { onMainStreet: SI }, "sobre via secundaria": { onSecondaryRoad: SI },
  "cerca de parques": { nearbyPark: SI }, "cerca de transporte publico": { nearbyPublicTransport: SI },
  "cerca de supermercados": { nearbySupermarket: SI }, "cerca de centros comerciales": { nearbyShoppingCenter: SI },
  "cerca de colegios": { nearGardensAndSchools: SI, nearbySchoolCollege: SI }, "cerca de universidades": { nearbySchoolCollege: SI },
  "cerca de hospitales": { nearHospitals: SI }, "cerca de restaurantes": { nearRestaurants: SI }, "cerca de gimnasios": { nearGymnasium: SI },
  "acceso para camiones": { truckAccess: SI }, "acceso para tractomulas": { "accessDoorForTractor-trailers": SI },
  "altura libre": { unobstructedHeight: SI }, "oficinas": { hasOffices: SI, administrativeOffices: SI },
  "piso de alta resistencia": { highResistanceFloor: SI },
  "lote vacio": { emptyLot: SI, lotType: "Lote vacío" }, "lote en construccion": { lotType: "Lote en construcción" },
};

const PISOS = [["ceramic", "Cerámica"], ["porcelan", "Porcelanato"], ["laminad", "Laminado"], ["baldosa", "Baldosa"], ["marmol", "Marmol"],
  ["alfombra", "Alfombra"], ["cement", "Cemento"], ["concret", "Cemento"], ["madera", "Madera"], ["parquet", "Madera"]];
function tipoDePiso(p, cs) {
  const t = norm(p.tipo_piso) || (cs.has("pisos en porcelanato") ? "porcelanato" : cs.has("pisos en madera") ? "madera" : cs.has("pisos en marmol") ? "marmol" : "");
  if (!t) return "";
  const x = PISOS.find(([clave]) => t.includes(clave));
  return x ? x[1] : "Otro";
}

// El catálogo oficial pide saber si el calentador es a gas o eléctrico; la casilla «Calentador agua» no lo dice.
// Solo se manda cuando la descripción escrita en la ficha lo aclara.
function tipoDeCalentador(p, cs) {
  const d = norm(p.descripcion);
  if (/calentador(es)?( de (agua|paso))?( es)? a gas\b/.test(d)) return "Gas";
  if (/calentador(es)?( de (agua|paso))?( es)? electric/.test(d)) return "Electrico";
  return "";
}

// Valores EXACTOS que acepta Metrocuadrado para builtTime (con tildes y eñe; probado el 30-09-2026).
export function builtTimeDesde(p) {
  const v = p.antiguedad ?? p.edad_inmueble;
  const a = v === null || v === undefined || v === "" ? -1 : Number(v);
  if (!(a >= 0)) return null;
  if (a <= 5) return "Entre 0 y 5 años";
  if (a <= 10) return "Entre 5 y 10 años";
  if (a <= 20) return "Entre 10 y 20 años";
  return "Más de 20 años";
}

const positivo = (...vs) => vs.map(Number).find((n) => n > 0) || 0;
const VIVIENDAS = [1, 2, 14];

// Devuelve { seguras, supuestas }. «supuestas» son valores que el formulario guarda en 0 cuando no se llenan:
// sirven para un aviso nuevo (varios son obligatorios), pero no pisan lo que el aviso ya tenga en el portal.
export function amenidadesDe(p, tipo) {
  const cs = caracteristicasDe(p), seguras = {}, supuestas = {};
  for (const c of cs) Object.assign(seguras, MAPA[c]);

  const antiguedad = builtTimeDesde(p);
  if (antiguedad) (Number(p.antiguedad ?? p.edad_inmueble) > 0 || cs.has("construccion nueva") ? seguras : supuestas).builtTime = antiguedad;
  const cuenta = (clave, valor, max) => {
    const n = Math.round(Number(valor));
    if (valor === null || valor === undefined || valor === "" || !(n >= 0)) return;
    (n > 0 ? seguras : supuestas)[clave] = String(Math.min(n, max));
  };
  if (Number(p.habitaciones) > 0) cuenta("rooms", p.habitaciones, 20);
  cuenta("bathrooms", p.banos, 20);
  cuenta("garages", p.garajes ?? p.parqueaderos, 100);

  const construida = positivo(p.m2_construccion, p.area_construida), terreno = positivo(p.m2_terreno, p.area_total);
  if (construida) seguras.builtArea = String(construida);
  if (terreno || construida) seguras.area = String(terreno || construida);
  if (terreno && (tipo === 2 || tipo === 15)) seguras.lotArea = String(terreno);
  if (Number(p.piso) > 0) seguras.floorNumber = String(Math.round(Number(p.piso)));
  const niveles = Number(p.pisos_totales);
  if (tipo === 2 && niveles >= 1 && niveles <= 5) seguras.levels = String(Math.round(niveles));
  const asc = Number(p.num_elevadores || 0);
  if (asc > 0) { seguras.lifts = String(Math.min(asc, 4)); seguras.elevator = SI; }

  (p.precio_negociable ? seguras : supuestas).negotiable = p.precio_negociable ? SI : "false";
  if (p.acepta_mascotas === true) seguras.petsAllowed = SI;
  if (p.deposito === true) seguras.utilityRoom = SI;
  if (p.tiene_piscina === true) seguras.pool = SI;

  const gas = cs.has("estufa gas"), electrica = cs.has("estufa electrica");
  if (gas || electrica) seguras.stoveType = gas && electrica ? "Mixta" : gas ? "Gas" : "Electrica";
  const calentador = tipoDeCalentador(p, cs);
  if (calentador) seguras.heaterType = calentador;
  if (cs.has("terraza")) { seguras.terraceOrBalcony = "Terraza"; seguras.terrace = SI; }
  if (cs.has("balcon")) seguras.terraceOrBalcony = cs.has("terraza") && !(tipo === 1 || tipo === 14) ? "Terraza" : "Balcón";
  if (cs.has("parqueadero privado")) seguras.garageType = "Propio";
  else if (cs.has("parqueadero comunal")) seguras.garageType = "Comunal";
  const piso = tipoDePiso(p, cs);
  if (piso) {
    seguras.flooringType = piso;
    const casilla = { Madera: "woodenFloor", Alfombra: "carpetedFloor", Baldosa: "tiledFloor", Porcelanato: "porcelainTiledFloor" }[piso];
    if (casilla) seguras[casilla] = SI;
  }

  // Un apartamento o apartaestudio siempre está en un edificio, y una vivienda en zona de vivienda (ya se enviaban así).
  if (tipo === 1 || tipo === 14) seguras.inBuilding = SI;
  if (VIVIENDAS.includes(tipo) && !cs.has("zona campestre")) seguras.residentialZone = SI;
  return { seguras, supuestas };
}

// Lo que mandaba la versión anterior de la función (hasta el 30/12/2026). Sirve para la primera actualización
// de un aviso viejo: permite distinguir lo que puso LoMaz Home de lo que se puso a mano en el portal.
export function amenidadesAntiguas(p) {
  const a = { negotiable: p.precio_negociable ? SI : "false", petsAllowed: p.acepta_mascotas ? SI : "false", inBuilding: SI, residentialZone: SI };
  const bt = builtTimeDesde(p), gar = Number(p.garajes ?? p.parqueaderos ?? -1), asc = Number(p.num_elevadores || 0);
  if (bt) a.builtTime = bt;
  if (Number(p.habitaciones) > 0) a.rooms = String(Number(p.habitaciones));
  if (p.banos !== null && p.banos !== undefined) a.bathrooms = String(Number(p.banos));
  if (gar >= 0) a.garages = String(gar);
  if (Number(p.piso) > 0) a.floorNumber = String(Number(p.piso));
  if (asc > 0) { a.lifts = String(Math.min(asc, 4)); a.elevator = SI; }
  if (p.deposito === true) a.utilityRoom = SI;
  if (p.tiene_piscina === true) a.pool = SI;
  return a;
}

// ---------- Catálogo oficial ----------
export function catalogoValido(c) {
  return Array.isArray(c) && c.length > 0 && c.every((x) => x && typeof x.amenity === "string");
}
function admite(regla, valor) {
  const r = String(regla || ""), v = String(valor);
  if (!r) return true;
  if (r.includes("|")) return r.split("|").includes(v);
  const rango = r.match(/^(-?[\d.]+)-(-?[\d.]+)$/);
  if (rango) return v.trim() !== "" && Number(v) >= Number(rango[1]) && Number(v) <= Number(rango[2]);
  return true;
}
// Deja solo lo que el catálogo de ese tipo de inmueble acepta. Un solo valor de más hace rechazar el aviso completo.
export function filtrar(amenidades, catalogo) {
  const reglas = new Map(catalogo.map((x) => [x.amenity, x.restrictions])), ok = {}, fuera = [];
  for (const [k, v] of Object.entries(amenidades)) {
    if (v === null || v === undefined || v === "") continue;
    if (reglas.has(k) && admite(reglas.get(k), v)) ok[k] = String(v);
    else fuera.push(k);
  }
  return { amenidades: ok, fuera };
}

// ---------- Lo que el aviso tiene hoy en el portal ----------
// Acepta las formas usuales: { clave: valor } o una lista de { amenity | key | name…, value }.
// Los nombres en español del catálogo («conGimnasio») se pasan a su clave («gym»). Si no se entiende, devuelve null.
export function leerAviso(respuesta, catalogo) {
  const claves = new Map(), reglas = new Map();
  for (const x of catalogo) {
    claves.set(x.amenity, x.amenity);
    reglas.set(x.amenity, String(x.restrictions || ""));
    if (x.name && !claves.has(x.name)) claves.set(x.name, x.amenity);
  }
  // El valor se deja escrito como lo pide el catálogo («1» o «Sí» -> «true», «gas» -> «Gas», «16.0» -> «16»).
  const valor = (v, regla) => {
    if (v === null || v === undefined || v === "") return undefined;
    if (typeof v === "object") return valor(v.value ?? v.valor ?? v.val, regla);
    const s = String(v).trim();
    if (regla === "true|false") return /^(true|1|s|si|sí|y|yes)$/i.test(s) ? SI : /^(false|0|n|no)$/i.test(s) ? "false" : s;
    if (regla.includes("|")) return regla.split("|").find((x) => norm(x) === norm(s)) || s;
    return /^\d+\.0+$/.test(s) ? String(Number(s)) : s;
  };
  function traducir(a) {
    const pares = Array.isArray(a)
      ? a.map((x) => x && typeof x === "object" ? [x.amenity ?? x.key ?? x.name ?? x.id, x.value ?? x.valor ?? x.val] : [x, SI])
      : Object.entries(a);
    const r = {};
    let conocidas = 0;
    for (const [k, v] of pares) {
      const clave = claves.get(String(k));
      if (!clave) continue;
      const x = valor(v, reglas.get(clave));
      conocidas++;
      if (x !== undefined) r[clave] = x;
    }
    return conocidas ? r : null;
  }
  const vistos = new Set(), cola = [respuesta];
  while (cola.length) {
    const o = cola.shift();
    if (!o || typeof o !== "object" || vistos.has(o)) continue;
    vistos.add(o);
    if (!Array.isArray(o)) for (const k of ["amenities", "amenidades", "features", "caracteristicas"]) {
      if (o[k] && typeof o[k] === "object") { const r = traducir(o[k]); if (r) return r; }
    }
    cola.push(...Object.values(o));
  }
  return null;
}

// Un envío se guarda como lista de «clave=valor».
export function firmas(amenidades) { return Object.entries(amenidades).map(([k, v]) => k + "=" + String(v).toLowerCase()); }

// filas: envíos guardados en portal_envios, del más nuevo al más viejo. Cuenta el último y los de las últimas 24 horas,
// porque el portal tarda en aplicar un cambio y mientras tanto devuelve la versión anterior. null si no hay ninguno.
export function previasDe(filas, ahora = Date.now()) {
  const f = (filas || []).filter((x) => x && Array.isArray(x.enviado));
  if (!f.length) return null;
  return [...new Set(f.filter((x, i) => i === 0 || ahora - Date.parse(x.creado_en) < 864e5).flatMap((x) => x.enviado))];
}

// { seguras, supuestas }: lo de la ficha. actuales: lo que hoy tiene el aviso. previas: firmas de lo que LoMaz Home mandó antes.
export function combinar({ seguras, supuestas }, actuales, previas) {
  const final = {}, conservadas = [], nuestras = new Set(previas || []);
  for (const [k, v] of Object.entries(actuales || {})) {
    if (k in seguras) continue;
    // Lo mandó LoMaz Home, sigue igual y ya no está en la ficha: alguien lo desmarcó aquí.
    const nuestra = nuestras.has(k + "=" + String(v).toLowerCase());
    if (nuestra && !(k in supuestas)) continue;
    final[k] = v;
    if (!nuestra && v !== "false" && v !== "0") conservadas.push(k);
  }
  for (const [k, v] of Object.entries(supuestas)) if (!(k in final)) final[k] = v;
  Object.assign(final, seguras);
  return { amenidades: final, conservadas };
}

// Un dato suelto del aviso (administración, video…), donde sea que venga en la respuesta.
export function campoDe(respuesta, nombre) {
  const vistos = new Set(), cola = [respuesta];
  while (cola.length) {
    const o = cola.shift();
    if (!o || typeof o !== "object" || vistos.has(o)) continue;
    vistos.add(o);
    const v = o[nombre];
    if ((typeof v === "string" && v.trim()) || typeof v === "number") return String(v).trim();
    cola.push(...Object.values(o));
  }
  return "";
}
