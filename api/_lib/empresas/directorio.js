// Directorio de empresas de Bogotá para el buscador (empresas.html).
//
// De dónde sale: Overture Maps, tema «places». Es un mapa abierto que publican cada mes Meta,
// Microsoft, Foursquare y otros. Sus licencias (CDLA Permissive 2.0, Apache 2.0 y CC0) dejan
// guardarlo y usarlo en un negocio diciendo la fuente. No trae datos de Google.
//
// Cómo se lee: el archivo mundial pesa más de 10 GB, pero viene ordenado por zonas y cada bloque dice
// qué pedazo del mapa cubre. Se piden solo los bloques que tocan a Bogotá (unos 17).
//
// Qué se guarda: negocios de los giros de lomaz-empresas.js, abiertos, con teléfono, página o correo.
// Los oficios de una sola persona quedan por fuera.

const { zstdDecompressSync } = require("node:zlib");
const { GIRO_DE, plano } = require("../../../lomaz-empresas.js");

const S3 = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/";
const CAJA = { x0: -74.23, x1: -73.99, y0: 4.46, y1: 4.84 };     // Bogotá urbana
const CONFIANZA_MINIMA = 0.55;                                    // qué tan seguro es que el sitio exista
const COLUMNAS = ["id", "bbox", "names", "taxonomy", "brand", "confidence", "operating_status", "phones", "websites", "emails", "addresses", "sources"];
// Páginas que no son de la empresa: no sirven para saber cuántas sedes tiene ni para abrirlas como «su página».
const AJENAS = /(^|\.)(facebook|instagram|wa|whatsapp|linktr|google|goo|youtube|tiktok|twitter|x|blogspot|wixsite|wordpress|negocio|business|bit|waze|linkedin|rappi|paginasamarillas|mercadolibre|mercadoshops)\.[a-z.]+$/i;

function dominio(url){
  try{ const h = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); return AJENAS.test(h) ? "" : h; }catch(e){ return ""; }
}
// Solo números colombianos: celular (3xx, 10 dígitos), fijo nuevo (60x, 10) o fijo viejo de Bogotá (7).
function telefono(lista){
  for(const t of lista || []){
    let d = String(t).replace(/\D/g, "").replace(/^(00)?57(?=\d{8,10}$)/, "");
    if(/^1\d{7}$/.test(d)) d = "60" + d;            // indicativo viejo de Bogotá: 1 + 7 dígitos
    if(/^[2-8]\d{6}$/.test(d)) d = "601" + d;       // fijo sin indicativo
    if(/^3\d{9}$/.test(d) || /^60[1-8]\d{7}$/.test(d)) return d;
  }
  return null;
}
// Solo correos de la empresa: los que nombran un área o el propio negocio. Los demás suelen ser de una
// persona (nombre.apellido@) y no se guardan.
const AREAS = /^(info|contact|ventas?|comercial|dircomercial|servicio|atencion|admin|administra|gerencia|recepcion|secretaria|admisi|admiss|mercadeo|marketing|comunica|soporte|pedidos|reservas?|citas|compras|cotiza|postventa|asesor|sac|pqr|hola|hello|oficina|bodega|logistica|operaciones|bogota|colombia|tienda|almacen|taller|cliente|correspondencia|notifica)/;
function correo(lista, nombre){
  const c = String((lista || [])[0] || "").trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(c) || /sentry|example|wixpress|noreply|no-reply/.test(c)) return null;
  const antes = c.split("@")[0].replace(/[^a-z]/g, "");
  const suyo = propias(nombre || "").some(function(w){ return w.length >= 4 && antes.indexOf(w) >= 0; });
  return AREAS.test(antes) || suyo ? c.slice(0, 160) : null;
}

// Un lugar de Overture → una fila del directorio, o null si no sirve.
function fila(l, version){
  const nombre = String((l.names && l.names.primary) || "").replace(/\s+/g, " ").trim();
  const tipo = l.taxonomy && l.taxonomy.primary, giro = GIRO_DE[tipo], b = l.bbox || {};
  if(!giro || nombre.length < 2 || nombre.length > 120 || !(l.confidence >= CONFIANZA_MINIMA)) return null;
  if(/closed/.test(String(l.operating_status || ""))) return null;
  if(!(b.xmin > CAJA.x0 && b.xmin < CAJA.x1 && b.ymin > CAJA.y0 && b.ymin < CAJA.y1)) return null;
  const dir = (l.addresses || [])[0] || {}, web = (l.websites || []).find(function(w){ return dominio(w); }) || null;
  if(dir.country && dir.country !== "CO") return null;
  const tel = telefono(l.phones), mail = correo(l.emails, nombre);
  if(!tel && !web && !mail) return null;
  const fuentes = [], fechas = [];
  (l.sources || []).forEach(function(s){ if(s.dataset && s.dataset !== "Overture" && fuentes.indexOf(s.dataset) < 0){ fuentes.push(s.dataset); if(s.update_time) fechas.push(String(s.update_time instanceof Date ? s.update_time.toISOString() : s.update_time).slice(0, 10)); } });
  return {
    id: l.id, nombre: nombre, giro: giro, tipo: tipo, marca: (l.brand && l.brand.names && l.brand.names.primary) || null,
    direccion: String(dir.freeform || "").trim().slice(0, 160) || null, municipio: String(dir.locality || "").trim().slice(0, 60) || null,
    telefono: tel, web: web ? String(web).slice(0, 300) : null, dominio: dominio(web) || null, correo: mail,
    lat: Math.round(b.ymin * 1e6) / 1e6, lon: Math.round(b.xmin * 1e6) / 1e6, confianza: Math.round(l.confidence * 100) / 100,
    fuentes: fuentes.join(", ").slice(0, 120) || "Overture", dato_del: fechas.sort().pop() || null, version: version, sedes: 1
  };
}

// Quita repetidos (mismo nombre y mismo teléfono o a menos de ~60 m) y cuenta sedes por página o marca.
function ordenar(filas){
  const vistos = new Map(), salida = [];
  filas.sort(function(a, b){ return b.confianza - a.confianza; }).forEach(function(f){
    const n = plano(f.nombre), k1 = n + "|" + (f.telefono || ""), k2 = n + "|" + f.lat.toFixed(3) + "," + f.lon.toFixed(3);
    if((f.telefono && vistos.has(k1 + "|" + f.lat.toFixed(2))) || vistos.has(k2)) return;
    vistos.set(k1 + "|" + f.lat.toFixed(2), 1); vistos.set(k2, 1); salida.push(f);
  });
  // Sedes: comparten página o marca Y alguna palabra propia del nombre. Hay páginas viejas que figuran
  // en negocios que no tienen nada que ver; en esas, la página se borra.
  const grupos = Object.create(null);
  salida.forEach(function(f){ const k = f.dominio || (f.marca ? "m:" + plano(f.marca) : ""); if(k) (grupos[k] = grupos[k] || []).push(f); });
  Object.keys(grupos).forEach(function(k){
    const g = grupos[k], veces = Object.create(null), junto = plano(k).replace(/ /g, "");
    g.forEach(function(f){ f._p = propias(f.nombre); f._p.forEach(function(w){ veces[w] = (veces[w] || 0) + 1; }); });
    const paso = g.map(function(f){ return { f: f, suya: f._p.some(function(w){ return w.length >= 3 && junto.indexOf(w) >= 0; }), n: Math.max.apply(null, [1].concat(f._p.map(function(w){ return veces[w]; }))) }; });
    paso.forEach(function(x){ delete x.f._p; x.f.sedes = x.n; if(g.length >= 4 && !x.suya && x.n < 3){ x.f.web = null; x.f.dominio = null; x.f.sedes = 1; } });
  });
  return salida.filter(function(f){ return f.telefono || f.web || f.correo; });
}

const COMUNES = ("academia almacen auto autopartes bodega bogota calle carrera centro clinica club col colchones colegio colombia comercial compania de del drogueria droguerias el empresa express ferreteria gimnasio gym hotel la las limitada los ltda norte plaza restaurante sas servicios sucursal suba sur taller tienda tiendas y").split(" ");
function propias(nombre){ return Array.from(new Set(plano(nombre).split(" ").filter(function(w){ return w.length >= 2 && !/^\d+$/.test(w) && COMUNES.indexOf(w) < 0; }))); }

async function versionMasNueva(pedir){
  const x = await (await pedir(S3 + "?list-type=2&prefix=release/&delimiter=/")).text();
  const v = (x.match(/release\/(\d{4}-\d{2}-\d{2}\.\d+)\//g) || []).map(function(s){ return s.slice(8, -1); }).sort();
  if(!v.length) throw new Error("Overture no mostró ninguna versión");
  return v.pop();
}

async function bajar(version, pedir){
  const { parquetMetadataAsync, parquetReadObjects, asyncBufferFromUrl, cachedAsyncBuffer } = await import("hyparquet");
  const x = await (await pedir(S3 + "?list-type=2&prefix=release/" + version + "/theme=places/type=place/")).text();
  const archivos = Array.from(x.matchAll(/<Key>([^<]+\.parquet)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>/g));
  if(!archivos.length) throw new Error("Overture no tiene lugares en la versión " + version);
  const compressors = { ZSTD: function(d){ return new Uint8Array(zstdDecompressSync(d)); } };
  const filas = [];
  await Promise.all(archivos.map(async function(a){
    const base = await asyncBufferFromUrl({ url: S3 + a[1], byteLength: Number(a[2]), fetch: pedir });
    const meta = await parquetMetadataAsync(base);
    let inicio = 0; const tramos = [];
    meta.row_groups.forEach(function(g){
      const est = function(n){ const c = g.columns.find(function(c){ return c.meta_data.path_in_schema.join(".") === n; }); return c && c.meta_data.statistics; };
      const n = Number(g.num_rows), ex = est("bbox.xmin"), ey = est("bbox.ymin");
      if(!ex || !ey || (ex.min_value <= CAJA.x1 && ex.max_value >= CAJA.x0 && ey.min_value <= CAJA.y1 && ey.max_value >= CAJA.y0)) tramos.push([inicio, inicio + n]);
      inicio += n;
    });
    if(!tramos.length) return;
    const file = cachedAsyncBuffer(base);
    for(const t of tramos){
      const lugares = await parquetReadObjects({ file: file, metadata: meta, columns: COLUMNAS, rowStart: t[0], rowEnd: t[1], compressors: compressors });
      for(const l of lugares){ const f = fila(l, version); if(f) filas.push(f); }
    }
  }));
  return ordenar(filas);
}

module.exports = { bajar, versionMasNueva, fila, ordenar, telefono, correo, dominio };
