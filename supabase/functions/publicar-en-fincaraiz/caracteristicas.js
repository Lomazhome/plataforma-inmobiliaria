// Características de la ficha de LoMaz Home -> «categories» de Finca Raíz.
// Sin red ni base de datos, para poder probarlo en tests/caracteristicas-portales.test.mjs.
//
// Los números salen del campo «categories» del OpenAPI oficial (Integradores 1.0.0, leído el 30/12/2026).
// Al actualizar, la lista que se envía reemplaza la del aviso: combinar() suma a la ficha lo que se puso a mano
// en el portal (guardado en portal_envios) y solo quita lo que LoMaz Home había enviado y ya no está en la ficha.

export function normTxt(s) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export const CAT_MAP = {
  "piscina": 17, "piscina climatizada": 17, "piscina privada": 17,
  "jacuzzi": 125, "sauna": 125, "turco": 125,
  "gimnasio": 103,
  "cancha de tenis": 101, "cancha futbol": 163, "cancha squash": 100, "cancha multiple": 102, "cancha de baloncesto": 162,
  "juegos infantiles": 106, "parque infantil": 106, "zona infantil": 106,
  "salon comunal": 112, "salon social": 112, "salon de juegos": 105,
  "zona bbq": 177, "terraza bbq": 177,
  "senderos ecologicos": 249, "zonas verdes": 107,
  "porteria 24h": 115, "conserjeria": 115, "recepcion o lobby": 115,
  "seguridad 24h": 147, "vigilancia privada": 245,
  "camara seguridad": 117, "camaras de seguridad": 117,
  "control acceso": 253, "citofono": 130, "alarma": 120, "cerca electrica": 198,
  "porton electrico": 152, "puerta blindada": 218,
  "cuarto de escoltas": 108,
  "detector de humo": 212, "detector incendio": 149,
  "ascensor": 13,
  "gas natural": 133, "aire acondicionado": 1,
  "calefaccion": 116, "calentador agua": 128,
  "pozo agua": 166, "cisterna": 150, "tanque de agua": 150, "planta electrica": 118,
  "internet fibra optica": 190, "shut de basuras": 222,
  "terraza": 10, "balcon": 32, "patio": 16, "jardin": 7,
  "sotano": 274, "mezanine": 153, "mezzanine": 153,
  "estudio": 122, "cuarto servicio": 123, "bano servicio": 273, "bano auxiliar": 121,
  "lavanderia": 134, "zona de ropas": 134,
  "closets": 180, "closet": 180, "1 closet": 180, "2 closets": 180, "3 closets": 180, "4 o mas closets": 180, "vestidor": 180, "vestier": 180, "hall de alcobas": 124, "despensa": 155,
  "cuarto util": 11, "deposito": 11, "bodega privada": 11,
  "cocina integral": 20, "cocina semi integral": 174, "cocina equipada": 174,
  "cocina abierta": 131, "cocina americana": 131,
  "comedor auxiliar": 132, "sala comedor": 211, "comedor independiente": 211,
  "horno": 174, "estufa gas": 174, "estufa electrica": 174,
  "microondas": 174, "nevera": 174, "lavavajillas": 174,
  "chimenea": 129, "barra desayunadora": 127,
  "parqueadero cubierto": 207, "parqueadero descubierto": 290,
  "parqueadero doble": 109, "parqueadero visitantes": 5,
  "parqueadero moto": 164, "parqueadero privado": 230, "parqueadero comunal": 164, "bahias de parqueo": 244,
  "vista al mar": 126, "vista a la montana": 126, "vista panoramica": 126,
  "vista ciudad": 126, "vista al lago": 126, "vista exterior": 327, "vista interior": 326,
  "frente parque": 142, "esquinero": 201,
  "amoblado": 19, "duplex": 144, "penthouse": 146,
  "pisos en madera": 217, "pisos en porcelanato": 4, "pisos en marmol": 4,
  "conjunto cerrado": 12, "zona residencial": 139, "zona comercial": 137, "zona industrial": 138, "zona campestre": 136,
  "sobre via principal": 135, "sobre via secundaria": 189,
  "cerca de parques": 142, "cerca de transporte publico": 141, "cerca de supermercados": 143,
  "cerca de centros comerciales": 264, "cerca de colegios": 140, "cerca de universidades": 140, "cerca de restaurantes": 259,
  "acceso para camiones": 229, "acceso para tractomulas": 151, "altura libre": 232, "oficinas": 228,
  "piso de alta resistencia": 231, "lote vacio": 195, "lote en construccion": 194,
};
// Tipo de piso declarado en LoMaz Home -> id de característica de Finca Raíz.
const PISO_MAP = {
  "madera": 217, "laminado": 217, "parquet": 217,
  "marmol": 4, "baldosa": 4, "porcelanato": 4, "ceramica": 4,
  "alfombra": 216, "cemento": 191,
};

export function listaCaract(p) {
  const vals = [];
  const add = (v) => {
    if (!v) return;
    if (Array.isArray(v)) { v.forEach((x) => { if (x) vals.push(String(x)); }); return; }
    if (typeof v === "string") {
      const s = v.trim();
      if (!s) return;
      if (s.charAt(0) === "[") { try { add(JSON.parse(s)); return; } catch (_e) { /* no era JSON */ } }
      s.split(",").forEach((x) => { if (x.trim()) vals.push(x.trim()); });
    }
  };
  add(p.caracteristicas);
  add(p.amenidades);
  return vals;
}
function ids(p, mapa) {
  const s = new Set();
  for (const t of listaCaract(p)) if (mapa[normTxt(t)]) s.add(mapa[normTxt(t)]);
  if (p.deposito === true) s.add(11);
  if (p.tiene_piscina === true) s.add(17);
  const piso = PISO_MAP[normTxt(p.tipo_piso)];
  if (piso) s.add(piso);
  return [...s].sort((a, b) => a - b);
}
export function mapCategorias(p) { return ids(p, CAT_MAP); }

// Lo que mandaba la versión anterior (hasta el 30/12/2026), con sus tres códigos equivocados: «Zonas verdes» en vez de
// senderos, «Ascensores comunales» en vez de elevador de carga y «Caldera» en vez de calentador. Se usa en la primera
// actualización de un aviso viejo, para quitarle esos errores sin tocar lo que se puso a mano.
export function categoriasAntiguas(p) {
  return ids(p, { ...CAT_MAP, "senderos ecologicos": 107, "elevador de carga": 317, "calentador agua": 116 });
}

// Finca Raíz tiene la misma característica repetida con dos números: se toman como una sola.
const IGUALES = { 294: 252, 295: 203, 296: 116, 297: 117, 298: 253, 299: 254, 300: 255, 301: 108, 302: 206, 303: 242, 304: 207, 305: 256,
  306: 241, 307: 5, 308: 118, 309: 115, 310: 105, 311: 265, 312: 150, 313: 257, 314: 220, 315: 10, 316: 205, 324: 213, 325: 125, 272: 123 };
const base = (id) => IGUALES[id] || id;
const VALIDAS = (id) => [1, 4, 5, 7, 10, 11, 12, 13, 16, 17, 19, 20, 32].includes(id) || (id >= 100 && id <= 277) || (id >= 288 && id <= 330);

// Lista de números del aviso publicado (GET /listing/{id}). null si la respuesta no trae la lista.
export function leerCategorias(aviso) {
  const c = aviso && typeof aviso === "object" ? (aviso.categories ?? (aviso.listing && aviso.listing.categories)) : null;
  if (!Array.isArray(c)) return null;
  const r = c.map((x) => Number(x && typeof x === "object" ? (x.id ?? x.category_id) : x));
  return r.every((n) => Number.isInteger(n)) ? r : null;
}

// filas: envíos guardados en portal_envios, del más nuevo al más viejo. Cuenta el último y los de las últimas 24 horas,
// porque el portal tarda en aplicar un cambio y mientras tanto devuelve la versión anterior. null si no hay ninguno.
export function previasDe(filas, ahora = Date.now()) {
  const f = (filas || []).filter((x) => x && Array.isArray(x.enviado));
  if (!f.length) return null;
  return [...new Set(f.filter((x, i) => i === 0 || ahora - Date.parse(x.creado_en) < 864e5).flatMap((x) => x.enviado))];
}

export function combinar(nuevas, actuales, previas) {
  const final = new Set(nuevas), ya = new Set(nuevas.map(base)), nuestras = new Set((previas || []).map(base)), conservadas = [];
  for (const id of actuales || []) {
    if (ya.has(base(id)) || nuestras.has(base(id)) || !VALIDAS(id)) continue;
    ya.add(base(id));
    final.add(id);
    conservadas.push(id);
  }
  return { categorias: [...final].sort((a, b) => a - b), conservadas };
}

// Topes del portal: un número por fuera de la lista hace rechazar el envío completo.
export function tope(valor, max, mas) {
  const n = Math.round(Number(valor));
  if (!(n > 0)) return 0;
  return n > max ? mas : n;
}
