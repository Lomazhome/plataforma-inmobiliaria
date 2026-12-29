// Comparables para el «ACM rápido» de LoMaz Home (acm.html).
// Busca avisos publicados en un portal (Finca Raíz o Metrocuadrado) parecidos al inmueble que se estudia
// y los devuelve como datos: precio, área, estrato, barrio y enlace del aviso.
//
// Cómo lo hace: le pide a Claude (API de Anthropic) que busque en la web SOLO dentro del portal y,
// cuando el portal lo permite, que abra la página de resultados de la zona. Es la misma búsqueda web
// que ya usa «Estudiar tema» del Agente de Marketing: no se entra a ningún sistema privado del portal.
//
// - La clave de Claude vive en Vercel (variable ANTHROPIC_API_KEY). El navegador nunca la ve.
// - Solo responde a asesores con la sesión iniciada en la plataforma.
// - Nunca devuelve un aviso cuyo enlace no haya salido de la búsqueda: así no hay avisos inventados.
// - Se llama una vez por portal (la página hace las dos llamadas al tiempo) para caber en los 60 s de la función.
//
// Para cambiar el modelo solo de esta función: variable ANTHROPIC_MODEL_ACM en Vercel.

const SUPABASE_URL = "https://lniouebpuuuqctrgxoiw.supabase.co";
// Llave pública (la misma de config.js). Solo sirve para comprobar la sesión del asesor.
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuaW91ZWJwdXV1cWN0cmd4b2l3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwODM5NjgsImV4cCI6MjA5MzY1OTk2OH0.8w-TcD8JKkHQpnybaj-ANz-4k4hznFoIwFr_ZatqPtA";

const API_CLAUDE = "https://api.anthropic.com/v1/messages";
const MODELO_RAPIDO = "claude-haiku-5-5";   // leer avisos y pasarlos a datos es trabajo sencillo: va primero el modelo rápido
const MODELO_BASE = "claude-sonnet-5-5";
const MODELO_RESPALDO = "claude-haiku-4-5";
const TIEMPO_MAX_MS = 52000;                // la función puede durar 60 s; se corta un poco antes para responder bien
const MAX_COMPARABLES = 14;

const PORTALES = {
  fincaraiz: {
    nombre: "Finca Raíz", dominio: "fincaraiz.com.co",
    pista: "En Finca Raíz, las páginas de resultados de una zona (dirección del tipo https://www.fincaraiz.com.co/venta/apartamentos/bogota/pinar-de-suba) traen el precio, el área y el enlace de cada aviso vigente: ábrelas con web_fetch. Los avisos individuales terminan en un número (…/194681461)."
  },
  metrocuadrado: {
    nombre: "Metrocuadrado", dominio: "metrocuadrado.com",
    pista: "En Metrocuadrado, las páginas de resultados no traen los avisos en el texto: trabaja con los avisos individuales (direcciones que contienen /inmueble/) que salgan en la búsqueda, que sí traen precio, área y estrato."
  }
};
const TIPOS = { apartamento: ["apartamento", "apartamentos"], casa: ["casa", "casas"], apartaestudio: ["apartaestudio", "apartaestudios"] };
const OPERACIONES = ["venta", "arriendo"];

/* ============================== 1. Utilidades ============================== */

function limpio(v, max){ return String(v === null || v === undefined ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 200); }
function fallo(http, codigo, mensaje, extra){ return { ok: false, http: http, cuerpo: Object.assign({ ok: false, codigo: codigo, mensaje: mensaje }, extra || {}) }; }
function aGuiones(t){ return limpio(t, 80).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }

// De la dirección solo se necesita la vía para ubicar la zona: se quitan torre, apartamento, interior y similares.
function soloVia(direccion){
  return limpio(direccion, 120).replace(/\b(apto|apartamento|ap|torre|to|interior|int|bloque|bl|casa|cs|piso|oficina|of|local|lc|etapa|manzana|mz)\b\.?\s*#?\s*[\w-]+/gi, " ").replace(/\s+/g, " ").trim();
}

function aNumero(v){
  if(typeof v === "number") return isFinite(v) ? v : 0;
  // se toma la primera cifra del texto («62,96 m2» → «62,96»; el 2 de «m2» no cuenta)
  let s = (String(v === null || v === undefined ? "" : v).match(/\d[\d.,]*/) || [""])[0].replace(/[.,]+$/, "");
  if(!s) return 0;
  // «354.000.000» o «1,250,000» son miles; «62,96» o «62.96» son decimales
  if(/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  s = s.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(s); return isFinite(n) ? n : 0;
}

/* ============================== 2. El encargo ============================== */

const VOZ = [
  "Eres un analista de mercado inmobiliario de LoMaz Home (Bogotá, Colombia). Tu trabajo es encontrar avisos publicados en un portal que sirvan de comparables para un inmueble, y pasarlos a datos.",
  "Reglas que no se rompen:",
  "1. Solo reportas avisos que aparezcan en los resultados de tus herramientas, con el precio y el área que el aviso dice. Nunca inventas, completas ni estimas un precio, un área, un estrato o un enlace. Si un dato no aparece, va null.",
  "2. El enlace de cada aviso es exactamente el que salió en los resultados.",
  "3. No reportas proyectos sobre planos ni avisos sin precio.",
  "4. Respondes únicamente con el objeto JSON pedido, sin texto antes ni después."
].join("\n");

function armarEncargo(p, portal){
  const tipoPlural = TIPOS[p.tipo][1];
  const lineas = [
    "INMUEBLE QUE SE ESTUDIA",
    "- Tipo: " + p.tipo + " en " + p.operacion,
    "- Ciudad: " + p.ciudad,
    "- Dirección (solo la vía): " + (p.via || "no la dieron"),
    "- Barrio o conjunto que dio el asesor: " + (p.barrio || "no lo dio; dedúcelo de la dirección"),
    "- Área: " + p.area + " m²",
    "- Estrato: " + p.estrato,
    "",
    "ENCARGO",
    "Busca en " + portal.nombre + " (" + portal.dominio + ") avisos de " + tipoPlural + " en " + p.operacion + " en ese mismo barrio y en los barrios pegados a él, con área entre " + Math.round(p.area * 0.7) + " y " + Math.round(p.area * 1.3) + " m². Prefiere los del mismo estrato y los del mismo conjunto si el asesor lo nombró.",
    portal.pista
  ];
  if(portal === PORTALES.fincaraiz && p.barrio){
    lineas.push("Empieza por abrir con web_fetch esta página de resultados (si no existe, busca la correcta): https://www.fincaraiz.com.co/" + p.operacion + "/" + tipoPlural + "/bogota/" + aGuiones(p.barrio));
  }
  lineas.push(
    "Tienes hasta cinco búsquedas y tres páginas abiertas: cambia las palabras entre una búsqueda y otra (el barrio, cada barrio pegado, el conjunto, la localidad) hasta reunir entre 6 y " + MAX_COMPARABLES + " avisos. Reporta también los avisos de la zona que sean de otro estrato o que no digan el estrato: la plataforma decide después cuáles usa. No te quedes con uno o dos avisos si los resultados muestran más.",
    "",
    "RESPUESTA (solo este JSON)",
    '{"zona":"barrio y localidad donde queda el inmueble","barrios":["nombres del barrio y de los barrios pegados que usaste"],"comparables":[{"titulo":"texto corto del aviso","url":"enlace exacto del aviso","precio":354000000,"area":62.96,"estrato":4,"barrio":"barrio que dice el aviso","habitaciones":3,"banos":2,"garajes":1,"antiguedad":"9 a 15 años"}]}',
    "precio: pesos colombianos, número entero sin puntos (en arriendo, el canon mensual sin administración). area: metros cuadrados (la privada si el aviso la trae; si no, la construida). estrato, habitaciones, banos, garajes: número o null. antiguedad: texto del aviso o null.",
    "Si no encuentras ningún aviso que sirva, responde con \"comparables\":[] y la zona."
  );
  return lineas.join("\n");
}

/* ============================== 3. La llamada a Claude ============================== */

function herramientas(portal, versionBusqueda, conFetch){
  const t = [{ type: versionBusqueda, name: "web_search", max_uses: 5, allowed_domains: [portal.dominio] }];
  if(conFetch) t.push({ type: "web_fetch_20250910", name: "web_fetch", max_uses: 3, allowed_domains: [portal.dominio], max_content_tokens: 14000 });
  return t;
}

async function llamar(clave, cuerpo, msRestantes){
  const corte = new AbortController();
  const reloj = setTimeout(function(){ corte.abort(); }, Math.max(1000, msRestantes));
  try{
    const resp = await fetch(API_CLAUDE, { method: "POST", headers: { "content-type": "application/json", "x-api-key": clave, "anthropic-version": "2023-06-01" }, body: JSON.stringify(cuerpo), signal: corte.signal });
    let datos = null; try{ datos = await resp.json(); }catch(e){ datos = null; }
    return { estado: resp.status, datos: datos };
  }catch(e){
    return { estado: 0, datos: null, tiempo: !!(e && e.name === "AbortError") };
  }finally{ clearTimeout(reloj); }
}

// Busca en el portal. Devuelve { ok, bloques, modelo, uso } o un fallo.
async function buscarEnPortal(clave, portal, encargo){
  const modelos = [process.env.ANTHROPIC_MODEL_ACM, MODELO_RAPIDO, process.env.ANTHROPIC_MODEL, MODELO_BASE, MODELO_RESPALDO].filter(function(m, i, a){ return m && a.indexOf(m) === i; });
  const limite = Date.now() + TIEMPO_MAX_MS;
  // Por cada modelo: primero con búsqueda y lectura de páginas; si la API rechaza la solicitud, versiones más simples.
  const intentos = [];
  modelos.forEach(function(modelo){
    const minimo = /sonnet-5-5/.test(modelo) ? { type: "between_tools" } : null;   // mismo ajuste que usa el Agente de Marketing con Sonnet 5.5
    if(minimo) intentos.push({ modelo: modelo, thinking: minimo, busqueda: "web_search_20250305", fetch: true });
    intentos.push({ modelo: modelo, thinking: null, busqueda: "web_search_20250305", fetch: true });
    intentos.push({ modelo: modelo, thinking: null, busqueda: "web_search_20250305", fetch: false });
    intentos.push({ modelo: modelo, thinking: null, busqueda: "web_search_20260209", fetch: false });
  });
  let saltarModelo = null, ultimo = null;
  for(let i = 0; i < intentos.length; i++){
    const it = intentos[i];
    if(saltarModelo === it.modelo) continue;
    if(limite - Date.now() < 8000) return fallo(504, "tiempo", "La búsqueda en " + portal.nombre + " tardó más de lo esperado. Vuelve a intentarlo.", { reintentar: true });
    const cuerpo = { model: it.modelo, max_tokens: 7000, system: VOZ, messages: [{ role: "user", content: encargo }], tools: herramientas(portal, it.busqueda, it.fetch) };
    if(it.thinking) cuerpo.thinking = it.thinking;

    let r = await llamar(clave, cuerpo, limite - Date.now());
    let bloques = (r.estado === 200 && r.datos && Array.isArray(r.datos.content)) ? r.datos.content.slice() : [];
    // Si Claude hizo una pausa a mitad de las búsquedas, se le pide continuar (máximo dos veces y solo si queda tiempo)
    let vueltas = 0;
    while(r.estado === 200 && r.datos && r.datos.stop_reason === "pause_turn" && vueltas < 2 && limite - Date.now() > 12000){
      vueltas++;
      const sigue = Object.assign({}, cuerpo, { messages: [{ role: "user", content: encargo }, { role: "assistant", content: bloques }] });
      r = await llamar(clave, sigue, limite - Date.now());
      if(r.estado === 200 && r.datos && Array.isArray(r.datos.content)) bloques = bloques.concat(r.datos.content);
    }
    ultimo = r;
    const err = (r.datos && r.datos.error) || {}, msj = String(err.message || "");
    if(r.estado === 200){
      const u = r.datos.usage || {};
      return { ok: true, bloques: bloques, parada: String(r.datos.stop_reason || ""), modelo: r.datos.model || it.modelo, uso: { entrada: u.input_tokens || 0, salida: u.output_tokens || 0, busquedas: ((u.server_tool_use || {}).web_search_requests) || 0 } };
    }
    if(r.estado === 0) return fallo(504, "tiempo", r.tiempo ? "La búsqueda en " + portal.nombre + " tardó más de lo esperado. Vuelve a intentarlo." : "No se pudo conectar con Claude. Vuelve a intentarlo.", { reintentar: true });
    if(r.estado === 401 || r.estado === 403) return fallo(502, "clave_invalida", "La clave de Claude guardada en Vercel no es válida o fue desactivada.");
    if(r.estado === 402 || /credit balance|billing|purchase credits/i.test(msj)) return fallo(502, "sin_saldo", "La cuenta de la API de Claude no tiene saldo. Recarga créditos en platform.claude.com (Settings > Billing).");
    if(r.estado === 429) return fallo(429, "limite", "Claude está recibiendo muchas solicitudes. Se reintenta en unos segundos.", { reintentar: true, esperar: 8 });
    if(r.estado === 404){ saltarModelo = it.modelo; continue; }
    if(r.estado >= 500) return fallo(503, "saturado", "Claude está saturado en este momento. Se reintenta en unos segundos.", { reintentar: true, esperar: 6 });
    if(r.estado === 400){
      if(/web.?search/i.test(msj) && /not enabled|disabled|not available|not permitted|not allowed/i.test(msj)){
        return fallo(502, "sin_busqueda", "La búsqueda web no está habilitada para esta clave de Claude. Actívala en platform.claude.com (Configuración de la organización > Capacidades > Permitir búsqueda web) y vuelve a intentarlo. Mensaje de la API: " + msj.slice(0, 300));
      }
      if(i + 1 < intentos.length) continue;   // se repite con una solicitud más simple antes de rendirse
    }
    return fallo(502, "error_ia", "Claude respondió con un error (" + r.estado + (err.type ? ", " + err.type : "") + ", modelo " + it.modelo + "): " + (msj || "sin detalle").slice(0, 300));
  }
  const e = (ultimo && ultimo.datos && ultimo.datos.error) || {};
  return fallo(502, "error_ia", "No se pudo usar el modelo de Claude configurado: " + String(e.message || "revisa la variable ANTHROPIC_MODEL en Vercel").slice(0, 300));
}

/* ============================== 4. De la respuesta a los comparables ============================== */

// Todo lo que las herramientas mostraron de verdad: enlaces de los resultados de búsqueda y texto de las páginas abiertas.
function loQueSeVio(bloques){
  const enlaces = [], paginas = [], busquedas = [], tropiezos = [];
  let texto = "";
  bloques.forEach(function(b){
    if(!b) return;
    if(b.type === "server_tool_use" && b.input){
      if(b.input.query) busquedas.push(String(b.input.query));
    }
    if(b.type === "web_search_tool_result" && Array.isArray(b.content)){
      b.content.forEach(function(x){ if(x && x.url){ enlaces.push(String(x.url)); texto += "\n" + x.url + " " + (x.title || ""); } });
    }
    if(b.type === "web_fetch_tool_result" && b.content && b.content.type === "web_fetch_result"){
      if(b.content.url) paginas.push(String(b.content.url));
      const doc = b.content.content || {}, src = doc.source || {};
      if(typeof src.data === "string" && src.type === "text") texto += "\n" + src.data;
    }
    // páginas o búsquedas que la herramienta no pudo traer (el portal no dejó, no existe, etc.)
    if(/_tool_result$/.test(String(b.type || "")) && b.content && /_error$/.test(String(b.content.type || ""))) tropiezos.push(String(b.type).replace("_tool_result", "") + ": " + String(b.content.error_code || "error"));
  });
  return { enlaces: enlaces, paginas: paginas, busquedas: busquedas, tropiezos: tropiezos, texto: texto };
}

// El JSON que escribió Claude: se toma el texto que viene después de la última herramienta.
function leerJSON(bloques){
  let ultimoResultado = -1;
  bloques.forEach(function(b, i){ if(b && /_tool_result$/.test(String(b.type || ""))) ultimoResultado = i; });
  const piezas = bloques.slice(ultimoResultado + 1).filter(function(b){ return b && b.type === "text" && typeof b.text === "string"; }).map(function(b){ return b.text; });
  let t = piezas.join("");
  if(t.indexOf("{") < 0) t = bloques.filter(function(b){ return b && b.type === "text" && typeof b.text === "string"; }).map(function(b){ return b.text; }).join("");
  const ini = t.indexOf("{"), fin = t.lastIndexOf("}");
  if(ini >= 0 && fin > ini){ try{ return JSON.parse(t.slice(ini, fin + 1)); }catch(e){} }
  // Si la respuesta quedó cortada o trae texto mezclado, se rescatan los avisos que sí quedaron completos
  const comparables = [];
  (t.match(/\{[^{}]*"url"[^{}]*\}/g) || []).forEach(function(trozo){ try{ comparables.push(JSON.parse(trozo)); }catch(e){} });
  if(!comparables.length && !/"comparables"\s*:\s*\[\s*\]/.test(t)) return null;
  const zona = /"zona"\s*:\s*"([^"]*)"/.exec(t), barrios = /"barrios"\s*:\s*(\[[^\]]*\])/.exec(t);
  let lista = []; try{ lista = barrios ? JSON.parse(barrios[1]) : []; }catch(e){ lista = []; }
  return { zona: zona ? zona[1] : "", barrios: lista, comparables: comparables, rescatado: true };
}

// Se queda solo con los avisos del portal, de la operación pedida, con precio y área creíbles y cuyo enlace sí salió en la búsqueda.
function depurar(json, portal, p, visto){
  const salida = [], usados = {};
  const otra = p.operacion === "venta" ? "arriendo" : "venta";
  (Array.isArray(json && json.comparables) ? json.comparables : []).forEach(function(c){
    if(!c || salida.length >= MAX_COMPARABLES) return;
    let u; try{ u = new URL(String(c.url || "")); }catch(e){ return; }
    const host = u.hostname.toLowerCase();
    if(u.protocol !== "https:" || !(host === portal.dominio || host.slice(-(portal.dominio.length + 1)) === "." + portal.dominio)) return;
    const ruta = u.pathname.replace(/\/+$/, "");
    if(ruta.length < 8) return;
    const cola = ruta.split("/").pop();
    const salio = visto.texto.indexOf(ruta) >= 0 || (cola.length >= 6 && visto.texto.indexOf(cola) >= 0);
    if(!salio) return;                                             // enlace que no salió de la búsqueda: se descarta
    if(new RegExp("(^|[-/])" + otra + "([-/]|$)").test(ruta.toLowerCase())) return;   // aviso de la otra operación
    const precio = Math.round(aNumero(c.precio)), area = Math.round(aNumero(c.area) * 100) / 100;
    const minimo = p.operacion === "venta" ? 20000000 : 200000, maximo = p.operacion === "venta" ? 100000000000 : 200000000;
    if(!(precio >= minimo && precio <= maximo) || !(area >= 12 && area <= 5000)) return;
    const limpia = "https://" + host + ruta;
    if(usados[limpia]) return; usados[limpia] = true;
    const entero = function(v, max){ const n = Math.round(aNumero(v)); return n > 0 && n <= max ? n : null; };
    salida.push({
      fuente: portal === PORTALES.fincaraiz ? "fincaraiz" : "metrocuadrado",
      titulo: limpio(c.titulo, 110), url: limpia, precio: precio, area: area,
      estrato: entero(c.estrato, 6), barrio: limpio(c.barrio, 60),
      habitaciones: entero(c.habitaciones, 20), banos: entero(c.banos, 20), garajes: entero(c.garajes, 20),
      antiguedad: limpio(c.antiguedad, 40) || null
    });
  });
  return salida;
}

/* ============================== 5. La puerta de entrada ============================== */

async function sesionValida(token){
  if(!token || token.length < 20) return false;
  try{
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SUPABASE_ANON, Authorization: "Bearer " + token } });
    if(!r.ok) return false;
    const u = await r.json();
    return !!(u && u.id);
  }catch(e){ return false; }
}

async function leerCuerpo(req){
  if(req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  let crudo = "";
  if(typeof req.body === "string") crudo = req.body;
  else if(Buffer.isBuffer(req.body)) crudo = req.body.toString("utf8");
  else{
    crudo = await new Promise(function(resolver){
      let t = "";
      req.on("data", function(c){ t += c; if(t.length > 20000) req.destroy(); });
      req.on("end", function(){ resolver(t); });
      req.on("error", function(){ resolver(""); });
    });
  }
  try{ return JSON.parse(crudo || "{}"); }catch(e){ return null; }
}

function responder(res, http, cuerpo){
  res.statusCode = http;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(cuerpo));
}

// Revisa y ordena lo que mandó la página. Devuelve { ok, p } o { ok:false, mensaje }.
function leerPedido(cuerpo){
  const portal = PORTALES[String(cuerpo.portal || "")];
  if(!portal) return { ok: false, mensaje: "Falta el portal." };
  const operacion = OPERACIONES.indexOf(cuerpo.operacion) >= 0 ? cuerpo.operacion : "";
  const tipo = TIPOS[cuerpo.tipo] ? cuerpo.tipo : "";
  const area = aNumero(cuerpo.area), estrato = Math.round(aNumero(cuerpo.estrato));
  const via = soloVia(cuerpo.direccion), barrio = limpio(cuerpo.barrio, 60);
  if(!operacion || !tipo) return { ok: false, mensaje: "Falta decir si es venta o arriendo y el tipo de inmueble." };
  if(!(area >= 12 && area <= 5000)) return { ok: false, mensaje: "Escribe el área del inmueble en metros cuadrados." };
  if(!(estrato >= 1 && estrato <= 6)) return { ok: false, mensaje: "Elige el estrato del inmueble." };
  if(via.length < 5 && barrio.length < 3) return { ok: false, mensaje: "Escribe la dirección o el barrio del inmueble." };
  return { ok: true, portal: portal, p: { operacion: operacion, tipo: tipo, area: area, estrato: estrato, via: via, barrio: barrio, ciudad: limpio(cuerpo.ciudad, 40) || "Bogotá" } };
}

async function atender(req, res){
  if(req.method !== "POST") return responder(res, 405, { ok: false, codigo: "metodo", mensaje: "Esta dirección solo recibe solicitudes de la plataforma." });
  const cuerpo = await leerCuerpo(req);
  if(!cuerpo) return responder(res, 400, { ok: false, codigo: "solicitud", mensaje: "La solicitud no se pudo leer." });

  const token = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "").replace(/^Bearer\s+/i, "");
  if(!(await sesionValida(token))) return responder(res, 401, { ok: false, codigo: "sesion", mensaje: "Tu sesión venció. Vuelve a entrar a la plataforma e inténtalo de nuevo." });

  const clave = process.env.ANTHROPIC_API_KEY;
  if(cuerpo.modo === "estado") return responder(res, 200, { ok: true, listo: !!clave });
  if(!clave) return responder(res, 503, { ok: false, codigo: "sin_clave", mensaje: "Falta conectar la clave de Claude en Vercel (variable ANTHROPIC_API_KEY)." });

  const pedido = leerPedido(cuerpo);
  if(!pedido.ok) return responder(res, 400, { ok: false, codigo: "solicitud", mensaje: pedido.mensaje });

  const b = await buscarEnPortal(clave, pedido.portal, armarEncargo(pedido.p, pedido.portal));
  if(!b.ok) return responder(res, b.http, b.cuerpo);

  const visto = loQueSeVio(b.bloques), json = leerJSON(b.bloques);
  if(!json) return responder(res, 502, { ok: false, codigo: "respuesta_invalida", mensaje: "La búsqueda en " + pedido.portal.nombre + " no devolvió datos que se puedan leer. Vuelve a intentarlo.", reintentar: true,
    diag: { parada: b.parada, modelo: b.modelo, busquedas: visto.busquedas.length, paginas: visto.paginas.length, tropiezos: visto.tropiezos.slice(0, 6), bloques: b.bloques.map(function(x){ return String((x && x.type) || "?"); }).join(",").slice(0, 400), cola: b.bloques.filter(function(x){ return x && x.type === "text"; }).map(function(x){ return x.text; }).join("").slice(-300) } });
  const comparables = depurar(json, pedido.portal, pedido.p, visto);
  const barrios = (Array.isArray(json.barrios) ? json.barrios : []).map(function(x){ return limpio(x, 60); }).filter(Boolean).slice(0, 8);
  return responder(res, 200, {
    ok: true, portal: String(cuerpo.portal), zona: limpio(json.zona, 90), barrios: barrios, comparables: comparables,
    descartados: Math.max(0, (Array.isArray(json.comparables) ? json.comparables.length : 0) - comparables.length),
    busquedas: visto.busquedas.slice(0, 6), paginas: visto.paginas.slice(0, 4), tropiezos: visto.tropiezos.slice(0, 6), parada: b.parada, modelo: b.modelo, uso: b.uso
  });
}

module.exports = async function handler(req, res){
  // El buscador de empresas entra por aquí: el plan de Vercel admite 12 funciones y ya están todas (ver vercel.json).
  if(/[?&]modulo=empresas(&|$)/.test(String(req.url || ""))) return require("./_lib/empresas/manejador.js")(req, res);
  try{ await atender(req, res); }
  catch(e){
    console.error("acm-comparables:", e && e.message);
    try{ responder(res, 500, { ok: false, codigo: "interno", mensaje: "Algo falló al buscar los comparables. Vuelve a intentarlo.", reintentar: true }); }catch(_){}
  }
};

// Se exportan para las pruebas
module.exports.interno = { armarEncargo: armarEncargo, leerPedido: leerPedido, loQueSeVio: loQueSeVio, leerJSON: leerJSON, depurar: depurar, aNumero: aNumero, soloVia: soloVia, PORTALES: PORTALES };
