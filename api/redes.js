// Publicador en redes de LoMaz Home (pantalla publicador.html).
//
// Todo pasa por esta única función porque el plan gratis de Vercel admite 12 y ya había 11.
//
//   GET  /r/codigo              enlace corto: cuenta el clic y lleva a la página con su origen marcado
//   GET  /conexion/meta|threads regreso del inicio de sesión de la red
//   POST { accion }             lo que pide la pantalla (con sesión) o el reloj (con la llave de servicio)
//
// Quién puede qué: el equipo de marketing prepara y corrige; aprueban Salomón y Angélica
// (roles 1 y 4); conecta y desconecta cuentas solo Salomón (rol 1).
//
// Variables en Vercel: SUPABASE_SERVICE_KEY y META_APP_SECRET (ya existen); META_APP_ID,
// THREADS_APP_ID y THREADS_APP_SECRET (nuevas, para conectar las cuentas).

const crypto = require("crypto");
const { SUPABASE_URL } = require("./_lib/supabase-servidor.js");
const cifrado = require("./_lib/redes/cifrado.js");
const reglas = require("./_lib/redes/reglas.js");
const meta = require("./_lib/redes/meta.js");
const threads = require("./_lib/redes/threads.js");
const { crearDatos } = require("./_lib/redes/datos.js");
const { crearMotor } = require("./_lib/redes/motor.js");

const SITIO = "https://www.lomazhome.com";
const APRUEBAN = [1, 4], CONECTAN = [1];
const EDITABLES = ["por_aprobar", "aprobada", "fallida", "por_revisar"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

class Aviso extends Error { constructor(http, mensaje){ super(mensaje); this.http = http; } }
function exigir(ok, http, mensaje){ if(!ok) throw new Aviso(http, mensaje); }

// ---------- Armar las publicaciones de una pieza del Planificador ----------

function codigoNuevo(){
  const letras = "abcdefghjkmnpqrstuvwxyz23456789";       // sin letras que se confunden (l, i, o, 0, 1)
  return Array.from(crypto.randomBytes(7), function(b){ return letras[b % letras.length]; }).join("");
}
function enlaceCorto(codigo){ return SITIO + "/r/" + codigo; }
const ENLACE_LOMAZ = /https?:\/\/(?:www\.)?lomazhome\.com\/[^\s)»"]*[^\s)»".,;:]/g;

// Cambia {{ENLACE}} y los enlaces a la página por el enlace corto de esa publicación.
function conEnlaceCorto(texto, codigo){
  return String(texto || "").replace(/\{\{\s*ENLACE\s*\}\}/g, enlaceCorto(codigo)).replace(ENLACE_LOMAZ, function(u){ return /\/r\/[a-z0-9]+$/.test(u) ? u : enlaceCorto(codigo); });
}

// Si el Agente no escribió texto para Threads, se parte del de Instagram: sin etiquetas y sin
// cortar frases, con el enlace al final.
function paraThreads(texto, codigo, conDestino){
  const limpio = String(texto || "").replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[^.\n!?]*(?:enlace|link)[^.\n!?]*[.!?]?/gi, "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
  const cola = conDestino ? "\n\n" + enlaceCorto(codigo) : "";
  let salida = "";
  for(const frase of limpio.match(/[^.!?\n]+[.!?]*\n?/g) || []){
    if(reglas.largo(salida + frase + cola, "threads") > 480) break;
    salida += frase;
  }
  return salida.trim() ? salida.trim() + cola : "";
}

function horaDeBogota(fecha, hora, ahora){
  const h = /^(\d{1,2}):(\d{2})/.exec(String(hora || "")) || [0, "12", "00"];
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || "")) ? fecha : new Date(ahora.getTime() + 19 * 3600000).toISOString().slice(0, 10);
  return new Date(dia + "T" + String(h[1]).padStart(2, "0") + ":" + h[2] + ":00-05:00").toISOString();
}

function armar(pieza, paquetes, ahora){
  let datos = null, url = null;
  (paquetes || []).forEach(function(q){ const d = q.paquete && q.paquete.piezas && q.paquete.piezas[pieza.id]; if(d){ datos = d; url = q.url; } });
  const bloque = {};
  ((datos && datos.secciones) || []).forEach(function(s){ (s.bloques || []).forEach(function(b){ if(b && b.id && !bloque[b.id]) bloque[b.id] = String(b.texto || ""); }); });
  const formato = { reel: "reel", carrusel: "carrusel" }[datos && datos.formato] || (/^reel/i.test(pieza.titulo || "") ? "reel" : /^carrusel/i.test(pieza.titulo || "") ? "carrusel" : "imagen");
  return reglas.REDES.map(function(red){
    const codigo = codigoNuevo(), propio = bloque[red] || "", base = propio || (red === "facebook" ? bloque.instagram || "" : "");
    const comentario = red === "threads" ? "" : bloque[red + "_comentario"] || "";
    const visto = (propio + " " + comentario).match(ENLACE_LOMAZ);
    const destino = [visto && visto[0], url].find(reglas.destinoValido) || null;
    return {
      codigo: codigo, pieza_id: pieza.id, titulo: String(pieza.titulo || "").slice(0, 200), red: red, formato: formato,
      texto: red === "threads" && !propio ? paraThreads(bloque.instagram, codigo, !!destino) : conEnlaceCorto(base, codigo),
      comentario: conEnlaceCorto(comentario, codigo) || null,
      destino_url: destino, programada_para: horaDeBogota(pieza.fecha, pieza.hora, ahora)
    };
  });
}

function limpiarArchivos(lista, carpeta){
  exigir(Array.isArray(lista) && lista.length >= 1 && lista.length <= 20, 400, "Elige al menos un archivo.");
  return lista.map(function(a){
    exigir(a && rutaValida(a.ruta, carpeta) && ["video", "imagen"].indexOf(a.tipo) >= 0, 400, "Un archivo no se reconoce. Vuelve a subirlo.");
    const n = function(v){ v = Number(v); return isFinite(v) && v > 0 ? v : 0; };
    return { ruta: a.ruta, tipo: a.tipo, ancho: n(a.ancho), alto: n(a.alto), duracion: n(a.duracion), peso: n(a.peso), alt: String(a.alt || "").slice(0, 1000) };
  });
}
function rutaValida(ruta, carpeta){ return new RegExp("^" + carpeta + "/[A-Za-z0-9-]{4,80}\\.(mp4|mov|jpg)$").test(String(ruta || "")); }

// ---------- Lo que pide la pantalla ----------

function crearAcciones(d){
  // d = { datos, clave, ahora, traer, apps }
  async function abierta(id){
    exigir(UUID.test(String(id || "")), 400, "Falta decir cuál publicación.");
    const p = await d.datos.publicacion(id);
    exigir(p, 404, "Esa publicación ya no existe.");
    exigir(EDITABLES.indexOf(p.estado) >= 0, 409, p.estado === "publicada" ? "Ya se publicó: no se puede cambiar desde aquí." : "Se está publicando en este momento.");
    return p;
  }
  // Volver a «por aprobar»: cualquier cambio borra la aprobación anterior.
  const DE_NUEVO = { estado: "por_aprobar", sello: null, aprobada_por: null, aprobada_en: null, avance: {}, intentos: 0, error: null };
  async function cambiar(p, cambios){
    const r = await d.datos.cambiarSiIgual(p.id, p.updated_at, Object.assign({}, DE_NUEVO, cambios));
    exigir(r, 409, "Alguien la cambió al mismo tiempo. Recarga y vuelve a mirar.");
    return r;
  }

  return {
    async tablero(){
      const ahora = d.ahora(), filas = await d.datos.tablero(new Date(ahora.getTime() - 60 * 86400000).toISOString());
      const conexiones = await d.datos.conexiones(), gente = await d.datos.interesados(filas.map(function(p){ return p.codigo; }));
      return {
        conexiones: conexiones,
        publicaciones: filas.map(function(p){
          const con = conexiones.find(function(c){ return c.red === p.red; });
          const faltan = EDITABLES.indexOf(p.estado) >= 0 && p.estado !== "aprobada" ? reglas.revisar(p, ahora) : [];
          if(faltan && EDITABLES.indexOf(p.estado) >= 0 && (!con || con.estado !== "activa")) faltan.push("Falta conectar " + reglas.LIMITES[p.red].nombre + ".");
          const v = Object.assign({}, p, { faltan: faltan, interesados: gente[p.codigo] || 0, enlace_corto: p.destino_url ? enlaceCorto(p.codigo) : null });
          ["sello", "avance", "tomada_hasta"].forEach(function(k){ delete v[k]; });
          return v;
        })
      };
    },

    async traer(c){
      exigir(UUID.test(String(c.pieza_id || "")), 400, "Falta elegir la pieza.");
      const pieza = await d.datos.pieza(c.pieza_id);
      exigir(pieza, 404, "Esa pieza ya no está en el Planificador.");
      const hay = (await d.datos.dePieza(pieza.id)).map(function(p){ return p.red; });
      const nuevas = armar(pieza, await d.datos.paquetes(), d.ahora()).filter(function(f){ return hay.indexOf(f.red) < 0; });
      if(nuevas.length) await d.datos.crear(nuevas);
      return { creadas: nuevas.length };
    },

    async guardar(c){
      const p = await abierta(c.id), cambios = { nota: null };
      exigir(!c.version || c.version === p.updated_at, 409, "Alguien la cambió al mismo tiempo. Recarga y vuelve a mirar.");
      if(typeof c.texto === "string") cambios.texto = c.texto.replace(/\r\n/g, "\n").trim().slice(0, 60000);
      if(typeof c.comentario === "string") cambios.comentario = c.comentario.trim().slice(0, 2000) || null;
      if(c.programada_para !== undefined){
        exigir(!isNaN(new Date(c.programada_para)), 400, "Esa fecha no se entiende.");
        cambios.programada_para = new Date(c.programada_para).toISOString();
      }
      await cambiar(p, cambios);
      return {};
    },

    // El archivo se sube una vez y queda en todas las redes de la pieza que aún no han salido.
    async archivos(c){
      exigir(UUID.test(String(c.pieza_id || "")), 400, "Falta elegir la pieza.");
      const lista = limpiarArchivos(c.archivos, c.pieza_id), video = lista[0].tipo === "video";
      exigir(!video || lista.length === 1, 400, "Sube un solo video por pieza.");
      exigir(!c.portada || rutaValida(c.portada, c.pieza_id), 400, "La portada no se reconoce. Vuelve a subirla.");
      const filas = (await d.datos.dePieza(c.pieza_id)).filter(function(p){ return EDITABLES.indexOf(p.estado) >= 0; });
      exigir(filas.length, 409, "Esa pieza no tiene publicaciones por salir.");
      const formato = video ? "reel" : lista.length > 1 ? "carrusel" : "imagen";
      for(const p of filas) await cambiar(p, { archivos: lista, portada: video ? c.portada || null : null, formato: formato });
      return {};
    },

    async aprobar(c, persona){
      exigir(APRUEBAN.indexOf(persona.rol_id) >= 0, 403, "Solo Salomón o Angélica pueden aprobar.");
      exigir(Array.isArray(c.publicaciones) && c.publicaciones.length >= 1 && c.publicaciones.length <= 10, 400, "Falta decir cuáles apruebas.");
      const listas = [];
      for(const x of c.publicaciones){
        const p = await abierta(x && x.id);
        // Se aprueba lo que se vio en pantalla: si cambió después de cargarla, hay que volver a mirar.
        exigir(x.version && x.version === p.updated_at, 409, "Algo cambió desde que abriste la página. Recarga y vuelve a mirar.");
        const faltan = reglas.revisar(p, d.ahora());
        exigir(!faltan.length, 422, faltan[0]);
        const con = await d.datos.conexion(p.red);
        exigir(con && con.estado === "activa", 422, "Falta conectar " + reglas.LIMITES[p.red].nombre + ".");
        listas.push({ p: p, cuenta: con.cuenta_id });
      }
      for(const l of listas) await cambiar(l.p, { estado: "aprobada", nota: null, sello: cifrado.sellar(l.p, l.cuenta, d.clave), aprobada_por: persona.id, aprobada_en: d.ahora().toISOString() });
      return { aprobadas: listas.length };
    },

    async devolver(c){
      const nota = String(c.nota || "").trim().slice(0, 1000);
      exigir(nota, 400, "Escribe qué hay que cambiar.");
      await cambiar(await abierta(c.id), { nota: nota });
      return {};
    },

    async cancelar(c){ await cambiar(await abierta(c.id), { estado: "cancelada" }); return {}; },

    async conectar(c, persona, res){
      exigir(CONECTAN.indexOf(persona.rol_id) >= 0, 403, "Solo Salomón puede conectar cuentas.");
      const red = c.red === "threads" ? "threads" : "meta", app = d.apps[red];
      exigir(app.id && app.secreto, 503, "Falta configurar la aplicación de " + (red === "threads" ? "Threads" : "Meta") + " en Vercel.");
      const nonce = crypto.randomBytes(18).toString("base64url");
      res.setHeader("Set-Cookie", "lomaz_redes=" + nonce + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
      const pase = cifrado.pase({ red: red, uid: persona.id, n: nonce }, d.clave, d.ahora());
      return { url: (red === "threads" ? threads : meta).urlConectar(app, SITIO + "/conexion/" + red, pase) };
    },

    async desconectar(c, persona){
      exigir(CONECTAN.indexOf(persona.rol_id) >= 0, 403, "Solo Salomón puede desconectar cuentas.");
      exigir(reglas.REDES.indexOf(c.red) >= 0, 400, "Falta decir cuál cuenta.");
      await d.datos.borrarConexion(c.red);
      return {};
    }
  };
}

// ---------- Regreso del inicio de sesión de la red ----------

async function volver(d, red, q, galleta){
  const pase = cifrado.leerPase(q.state, d.clave, d.ahora());
  if(!pase || pase.red !== red || !cifrado.iguales(pase.n, galleta)) return "vencio";
  if(!q.code) return "cancelada";
  const persona = await d.datos.persona(pase.uid);
  if(!persona || CONECTAN.indexOf(persona.rol_id) < 0) return "sin_permiso";
  const cuentas = await (red === "threads" ? threads : meta).conectar(d.traer, d.apps[red], q.code, SITIO + "/conexion/" + red, reglas.esCuentaPermitida, d.ahora());
  for(const c of cuentas) await d.datos.guardarConexion({
    red: c.red, cuenta_id: String(c.id), cuenta_nombre: c.nombre, credencial: cifrado.cifrar(c.token, d.clave, c.red), vence_en: c.vence,
    estado: "activa", conectada_en: d.ahora().toISOString(), conectada_por: pase.uid, actualizada_en: d.ahora().toISOString()
  });
  return cuentas.length === (red === "threads" ? 1 : 2) ? "lista" : cuentas.length ? "a_medias" : "otra_cuenta";
}

// ---------- Revisión de cada madrugada ----------

async function mantener(d){
  const hecho = { renovadas: 0, borrados: 0 };
  const t = await d.datos.conexion("threads");
  if(t && t.estado === "activa" && t.vence_en && new Date(t.vence_en) - d.ahora() < 30 * 86400000){
    try{
      const n = await threads.renovar(d.traer, cifrado.descifrar(t.credencial, d.clave, "threads"), d.ahora());
      await d.datos.cambiarConexion("threads", { credencial: cifrado.cifrar(n.token, d.clave, "threads"), vence_en: n.vence });
      hecho.renovadas++;
    }catch(e){ if(e.sesion) await d.datos.cambiarConexion("threads", { estado: "vencida", credencial: "" }); }
  }
  // Los archivos ya publicados se borran a los 7 días, si ninguna otra red de la pieza los necesita.
  for(const p of await d.datos.publicadasAntesDe(new Date(d.ahora().getTime() - 7 * 86400000).toISOString())){
    const hermanas = p.pieza_id ? (await d.datos.dePieza(p.pieza_id)).filter(function(x){ return x.id !== p.id && x.estado !== "publicada"; }) : [];
    if(hermanas.length) continue;
    const rutas = (p.archivos || []).map(function(a){ return a.ruta; }).concat(p.portada || []);
    await d.datos.borrarArchivos(rutas);
    await d.datos.cambiar(p.id, { archivos: [], portada: null });
    hecho.borrados += rutas.length;
  }
  return hecho;
}

// ---------- La puerta de entrada ----------

async function usuarioDeLaSesion(token, llave){
  if(!token || token.length < 20) return null;
  try{
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: llave, Authorization: "Bearer " + token } });
    const u = r.ok ? await r.json() : null;
    return u && u.id ? u.id : null;
  }catch(e){ return null; }
}
async function leerCuerpo(req){
  if(req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  let crudo = typeof req.body === "string" ? req.body : (Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "");
  if(!crudo) crudo = await new Promise(function(ok){
    let t = ""; req.on("data", function(c){ t += c; if(t.length > 200000) req.destroy(); });
    req.on("end", function(){ ok(t); }); req.on("error", function(){ ok(""); });
  });
  try{ return JSON.parse(crudo || "{}"); }catch(e){ return null; }
}
function responder(res, http, cuerpo){
  res.statusCode = http;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(cuerpo));
}
function llevar(res, url){
  res.statusCode = 302;
  res.setHeader("Location", url);
  res.setHeader("Cache-Control", "no-store");
  res.end();
}
function preguntas(req){
  const q = Object.fromEntries(new URL(req.url || "/", SITIO).searchParams);
  return Object.assign(q, req.query || {});
}

// Los robots que arman la vista previa del enlace no cuentan como clic.
const ROBOT = /bot|crawl|spider|facebookexternalhit|facebookcatalog|meta-external|preview|whatsapp|slurp|curl|python/i;

async function enlace(d, codigo, agente){
  if(!/^[a-z0-9]{6,12}$/.test(String(codigo || ""))) return SITIO + "/";
  const p = ROBOT.test(agente || "") ? await d.datos.porCodigo(codigo) : await d.datos.clic(codigo);
  if(!p || !reglas.destinoValido(p.destino_url)) return SITIO + "/";
  const u = new URL(p.destino_url);
  u.searchParams.set("utm_source", p.red);
  u.searchParams.set("utm_medium", "organico");
  if(p.pieza_id) u.searchParams.set("utm_campaign", "pieza-" + p.pieza_id.slice(0, 8));
  u.searchParams.set("utm_content", "pub-" + p.codigo);
  return u.toString();
}

async function atender(req, res){
  const servicio = process.env.SUPABASE_SERVICE_KEY;
  if(!servicio) return responder(res, 503, { ok: false, mensaje: "Falta configurar SUPABASE_SERVICE_KEY en Vercel." });
  const d = {
    datos: crearDatos(servicio), clave: cifrado.claveMaestra(process.env.META_APP_SECRET), traer: fetch, ahora: function(){ return new Date(); },
    apps: {
      meta: { id: process.env.META_APP_ID, secreto: process.env.META_APP_SECRET },
      threads: { id: process.env.THREADS_APP_ID, secreto: process.env.THREADS_APP_SECRET }
    }
  };
  if(req.method === "GET"){
    const q = preguntas(req);
    if(q.volver === "meta" || q.volver === "threads"){
      let como = "error";
      try{ como = await volver(d, q.volver, q, (/(?:^|;\s*)lomaz_redes=([\w-]+)/.exec(req.headers.cookie || "") || [])[1]); }
      catch(e){ console.error("redes conectar:", q.volver, e && e.message); }
      res.setHeader("Set-Cookie", "lomaz_redes=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
      return llevar(res, "/publicador.html?conexion=" + como + "#cuentas");
    }
    let a = SITIO + "/";
    try{ a = await enlace(d, q.ir, req.headers["user-agent"]); }catch(e){ console.error("redes enlace:", e && e.message); }
    return llevar(res, a);
  }
  if(req.method !== "POST") return responder(res, 405, { ok: false, mensaje: "Esta dirección solo recibe solicitudes de la plataforma." });

  const cuerpo = await leerCuerpo(req);
  if(!cuerpo) return responder(res, 400, { ok: false, mensaje: "La solicitud no se pudo leer." });
  if(!d.clave) return responder(res, 503, { ok: false, mensaje: "Falta configurar META_APP_SECRET en Vercel." });
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");

  if(cuerpo.accion === "avanzar" || cuerpo.accion === "mantenimiento"){
    if(!cifrado.iguales(token, servicio)) return responder(res, 401, { ok: false, mensaje: "No autorizado." });
    if(cuerpo.accion === "mantenimiento") return responder(res, 200, Object.assign({ ok: true }, await mantener(d)));
    const motor = crearMotor({ datos: d.datos, clave: d.clave, redes: { instagram: meta.crearInstagram(fetch), facebook: meta.crearFacebook(fetch), threads: threads.crearThreads(fetch) } });
    return responder(res, 200, { ok: true, resultado: await motor.avanzar() });
  }

  const uid = await usuarioDeLaSesion(token, servicio);
  if(!uid) return responder(res, 401, { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar a la plataforma." });
  const persona = await d.datos.persona(uid);
  if(!persona) return responder(res, 403, { ok: false, mensaje: "Esta sección es del equipo de marketing." });
  const acciones = crearAcciones(d);
  if(!Object.prototype.hasOwnProperty.call(acciones, String(cuerpo.accion))) return responder(res, 400, { ok: false, mensaje: "Acción desconocida." });
  const r = await acciones[cuerpo.accion](cuerpo, persona, res);
  return responder(res, 200, Object.assign({ ok: true, rol: { aprueba: APRUEBAN.indexOf(persona.rol_id) >= 0, conecta: CONECTAN.indexOf(persona.rol_id) >= 0 } }, r));
}

module.exports = async function handler(req, res){
  try{ await atender(req, res); }
  catch(e){
    if(e instanceof Aviso) return responder(res, e.http, { ok: false, mensaje: e.message });
    console.error("redes:", e && e.message);
    try{ responder(res, 500, { ok: false, mensaje: "Algo falló en la plataforma. Vuelve a intentarlo." }); }catch(_){}
  }
};
module.exports.interno = { armar: armar, paraThreads: paraThreads, conEnlaceCorto: conEnlaceCorto, horaDeBogota: horaDeBogota, crearAcciones: crearAcciones, volver: volver, mantener: mantener, enlace: enlace };
