// Threads. Usa su propio identificador y clave de aplicación (distintos a los de Facebook) y
// una credencial de 60 días que la revisión diaria renueva sola. Mismas funciones que meta.js.

const { crearPedir, ErrorRed } = require("./pedir.js");

const RAIZ = "https://graph.threads.com";
const API = RAIZ + "/v1.0";

function crearThreads(traer){
  const pedir = crearPedir(traer);
  async function estado(ctx){ return pedir("GET", API + "/" + ctx.avance.contenedor, ctx.token, { fields: "status,error_message" }); }
  async function listo(id, ctx){
    const e = await pedir("GET", API + "/" + id, ctx.token, { fields: "status,error_message" });
    if(e.status === "ERROR") throw new ErrorRed("Threads no pudo procesar el archivo.", { permanente: true });
    return e.status === "FINISHED";
  }
  function material(a, url){ return a.tipo === "video" ? { media_type: "VIDEO", video_url: url } : { media_type: "IMAGE", image_url: url, alt_text: a.alt }; }
  return {
    async preparar(ctx){
      const p = ctx.pub, base = API + "/" + ctx.cuenta + "/threads", av = ctx.avance || {};
      if(p.formato === "texto") return { contenedor: (await pedir("POST", base, ctx.token, { media_type: "TEXT", text: p.texto })).id };
      if(p.formato !== "carrusel") return { contenedor: (await pedir("POST", base, ctx.token, Object.assign({ text: p.texto }, material(p.archivos[0], await ctx.url(p.archivos[0].ruta))))).id };
      const hijos = av.hijos || [];
      if(!hijos.length) for(const a of p.archivos) hijos.push((await pedir("POST", base, ctx.token, Object.assign({ is_carousel_item: true }, material(a, await ctx.url(a.ruta))))).id);
      for(const h of hijos) if(!(await listo(h, ctx))) return { hijos: hijos };       // todavía no: el motor vuelve a llamar
      return { hijos: hijos, contenedor: (await pedir("POST", base, ctx.token, { media_type: "CAROUSEL", children: hijos.join(","), text: p.texto })).id };
    },
    async lista(ctx){
      const e = await estado(ctx);
      if(e.status === "ERROR") throw new ErrorRed("Threads no pudo procesar el archivo.", { permanente: true });
      if(e.status === "EXPIRED") throw new ErrorRed("Threads descartó el archivo por el tiempo. Hay que volver a intentarlo.", { reempezar: true });
      return e.status === "FINISHED";
    },
    async publicar(ctx){ return (await pedir("POST", API + "/" + ctx.cuenta + "/threads_publish", ctx.token, { creation_id: ctx.avance.contenedor })).id; },
    async salio(ctx){ return (await estado(ctx)).status === "PUBLISHED"; },
    async enlace(ctx, id){ return (await pedir("GET", API + "/" + id, ctx.token, { fields: "permalink" })).permalink; },
    comentar: null    // en Threads el enlace va dentro del texto
  };
}

function urlConectar(app, regreso, pase){
  return "https://threads.com/oauth/authorize?" + new URLSearchParams({ client_id: app.id, redirect_uri: regreso, scope: "threads_basic,threads_content_publish", response_type: "code", state: pase });
}

function vencimiento(segundos, ahora){ return new Date(ahora.getTime() + Number(segundos || 5184000) * 1000).toISOString(); }

async function conectar(traer, app, codigo, regreso, esPermitida, ahora){
  const pedir = crearPedir(traer);
  const corta = await pedir("POST", RAIZ + "/oauth/access_token", null, { client_id: app.id, client_secret: app.secreto, code: String(codigo).replace(/#_$/, ""), grant_type: "authorization_code", redirect_uri: regreso });
  const larga = await pedir("GET", RAIZ + "/access_token", null, { grant_type: "th_exchange_token", client_secret: app.secreto, access_token: corta.access_token });
  const yo = await pedir("GET", API + "/me", larga.access_token, { fields: "id,username" });
  if(!esPermitida(yo.username)) return [];
  return [{ red: "threads", id: yo.id, nombre: "@" + yo.username, token: larga.access_token, vence: vencimiento(larga.expires_in, ahora) }];
}

async function renovar(traer, token, ahora){
  const r = await crearPedir(traer)("GET", RAIZ + "/refresh_access_token", null, { grant_type: "th_refresh_token", access_token: token });
  return { token: r.access_token, vence: vencimiento(r.expires_in, ahora) };
}

module.exports = { crearThreads: crearThreads, urlConectar: urlConectar, conectar: conectar, renovar: renovar };
