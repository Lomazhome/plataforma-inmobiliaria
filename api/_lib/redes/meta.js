// Instagram y página de Facebook (Graph API de Meta).
//
// Cada red ofrece las mismas cuatro cosas al motor:
//   preparar(ctx)  sube o registra el material. Devuelve el avance que hay que guardar.
//   lista(ctx)     ¿la red ya terminó de procesarlo? (true / false)
//   publicar(ctx)  el único paso que no tiene marcha atrás. Devuelve el id de la publicación.
//   enlace(ctx, id) y comentar(ctx, id, texto)
// ctx = { cuenta, token, pub, avance, url(ruta) → enlace temporal al archivo }

const { crearPedir, ErrorRed } = require("./pedir.js");

const GRAPH = "https://graph.facebook.com/v26.0";
const PERMISOS = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "pages_manage_engagement",
  "instagram_basic", "instagram_content_publish", "instagram_manage_comments"];

function crearInstagram(traer){
  const pedir = crearPedir(traer);
  async function preparar(ctx){
    const p = ctx.pub, base = GRAPH + "/" + ctx.cuenta;
    if(p.formato === "reel"){
      const r = await pedir("POST", base + "/media", ctx.token, { media_type: "REELS", video_url: await ctx.url(p.archivos[0].ruta), cover_url: await ctx.url(p.portada), caption: p.texto, share_to_feed: true });
      return { contenedor: r.id };
    }
    if(p.formato === "imagen"){
      const r = await pedir("POST", base + "/media", ctx.token, { image_url: await ctx.url(p.archivos[0].ruta), alt_text: p.archivos[0].alt, caption: p.texto });
      return { contenedor: r.id };
    }
    const hijos = [];
    for(const a of p.archivos) hijos.push((await pedir("POST", base + "/media", ctx.token, { image_url: await ctx.url(a.ruta), alt_text: a.alt, is_carousel_item: true })).id);
    const r = await pedir("POST", base + "/media", ctx.token, { media_type: "CAROUSEL", children: hijos.join(","), caption: p.texto });
    return { contenedor: r.id };
  }
  async function estado(ctx){ return (await pedir("GET", GRAPH + "/" + ctx.avance.contenedor, ctx.token, { fields: "status_code,status" })).status_code; }
  return {
    preparar: preparar,
    async lista(ctx){
      const e = await estado(ctx);
      if(e === "ERROR") throw new ErrorRed("Instagram no pudo procesar el archivo.", { permanente: true });
      if(e === "EXPIRED") throw new ErrorRed("Instagram descartó el archivo por el tiempo. Hay que volver a intentarlo.", { reempezar: true });
      return e === "FINISHED";
    },
    async publicar(ctx){ return (await pedir("POST", GRAPH + "/" + ctx.cuenta + "/media_publish", ctx.token, { creation_id: ctx.avance.contenedor })).id; },
    // ¿Alcanzó a salir? Para cuando se cortó la conexión justo al publicar.
    async salio(ctx){ return (await estado(ctx)) === "PUBLISHED"; },
    async enlace(ctx, id){ return (await pedir("GET", GRAPH + "/" + id, ctx.token, { fields: "permalink" })).permalink; },
    async comentar(ctx, id, texto){ return (await pedir("POST", GRAPH + "/" + id + "/comments", ctx.token, { message: texto })).id; }
  };
}

function crearFacebook(traer){
  const pedir = crearPedir(traer);
  // Por esta vía Facebook solo recibe Reels de 3 a 90 segundos; lo más largo va como video de la página.
  function esReelCorto(p){ return p.archivos[0].duracion <= 90; }
  async function estadoVideo(ctx){ return (await pedir("GET", GRAPH + "/" + ctx.avance.video, ctx.token, { fields: "status" })).status || {}; }
  return {
    async preparar(ctx){
      const p = ctx.pub, base = GRAPH + "/" + ctx.cuenta;
      if(p.formato === "reel"){
        if(!esReelCorto(p)) return { directo: true };
        const r = await pedir("POST", base + "/video_reels", ctx.token, { upload_phase: "start" });
        const s = await pedir("POST", "https://rupload.facebook.com/video-upload/v26.0/" + r.video_id, null, {}, { Authorization: "OAuth " + ctx.token, file_url: await ctx.url(p.archivos[0].ruta) });
        if(!s.success) throw new ErrorRed("Facebook no recibió el video.");
        return { video: r.video_id };
      }
      const fotos = [];
      for(const a of p.archivos || []) fotos.push((await pedir("POST", base + "/photos", ctx.token, { url: await ctx.url(a.ruta), alt_text_custom: a.alt, published: false })).id);
      return { fotos: fotos };
    },
    async lista(ctx){
      if(!ctx.avance.video) return true;
      const e = await estadoVideo(ctx);
      if(e.video_status === "error") throw new ErrorRed("Facebook no pudo procesar el video.", { permanente: true });
      return ["upload_complete", "processing", "ready"].indexOf(e.video_status) >= 0 || (e.uploading_phase || {}).status === "complete";
    },
    async publicar(ctx){
      const p = ctx.pub, base = GRAPH + "/" + ctx.cuenta;
      if(p.formato === "reel" && ctx.avance.video){
        const r = await pedir("POST", base + "/video_reels", ctx.token, { upload_phase: "finish", video_id: ctx.avance.video, video_state: "PUBLISHED", description: p.texto });
        if(!r.success) throw new ErrorRed("Facebook no confirmó la publicación.");
        return ctx.avance.video;
      }
      if(p.formato === "reel") return (await pedir("POST", base + "/videos", ctx.token, { file_url: await ctx.url(p.archivos[0].ruta), description: p.texto })).id;
      const campos = { message: p.texto };
      (ctx.avance.fotos || []).forEach(function(id, i){ campos["attached_media[" + i + "]"] = { media_fbid: id }; });
      return (await pedir("POST", base + "/feed", ctx.token, campos)).id;
    },
    async salio(ctx){ return ctx.avance.video ? ((await estadoVideo(ctx)).publishing_phase || {}).status === "complete" : null; },
    async enlace(ctx, id){
      const u = (await pedir("GET", GRAPH + "/" + id, ctx.token, { fields: "permalink_url" })).permalink_url;
      return u && u[0] === "/" ? "https://www.facebook.com" + u : u;
    },
    async comentar(ctx, id, texto){ return (await pedir("POST", GRAPH + "/" + id + "/comments", ctx.token, { message: texto })).id; }
  };
}

// ---------- Conectar ----------
function urlConectar(app, regreso, pase){
  return "https://www.facebook.com/v26.0/dialog/oauth?" + new URLSearchParams({ client_id: app.id, redirect_uri: regreso, state: pase, response_type: "code", scope: PERMISOS.join(",") });
}

// Cambia el código por las dos conexiones (página e Instagram). Solo acepta las cuentas de LoMaz Home.
async function conectar(traer, app, codigo, regreso, esPermitida){
  const pedir = crearPedir(traer);
  const corta = await pedir("GET", GRAPH + "/oauth/access_token", null, { client_id: app.id, client_secret: app.secreto, redirect_uri: regreso, code: codigo });
  const larga = await pedir("GET", GRAPH + "/oauth/access_token", null, { grant_type: "fb_exchange_token", client_id: app.id, client_secret: app.secreto, fb_exchange_token: corta.access_token });
  const paginas = (await pedir("GET", GRAPH + "/me/accounts", larga.access_token, { fields: "id,name,access_token,instagram_business_account{id,username}", limit: 100 })).data || [];
  const salida = [];
  const pagina = paginas.find(function(p){ return esPermitida(p.name); });
  if(pagina) salida.push({ red: "facebook", id: pagina.id, nombre: pagina.name, token: pagina.access_token, vence: null });
  const conIg = paginas.find(function(p){ return p.instagram_business_account && esPermitida(p.instagram_business_account.username); });
  if(conIg) salida.push({ red: "instagram", id: conIg.instagram_business_account.id, nombre: "@" + conIg.instagram_business_account.username, token: conIg.access_token, vence: null });
  return salida;
}

module.exports = { crearInstagram: crearInstagram, crearFacebook: crearFacebook, urlConectar: urlConectar, conectar: conectar, PERMISOS: PERMISOS };
