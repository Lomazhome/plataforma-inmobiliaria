// Llamadas a Meta y Threads, y traducción de sus errores a palabras.

// permanente: reintentar no lo arregla. sesion: hay que volver a conectar la cuenta.
// contesto: la red alcanzó a decir «no»; entonces es seguro que no publicó.
class ErrorRed extends Error {
  constructor(mensaje, extra){ super(mensaje); Object.assign(this, { permanente: false, sesion: false, contesto: true }, extra || {}); }
}

function traducir(estado, err){
  const c = Number(err && err.code), sub = Number(err && err.error_subcode), detalle = String((err && (err.error_user_msg || err.message)) || "").slice(0, 200);
  if(c === 190 || c === 102 || estado === 401) return new ErrorRed("La conexión venció. Hay que volver a conectar la cuenta.", { permanente: true, sesion: true });
  if(c === 10 || (c >= 200 && c <= 299)) return new ErrorRed("La cuenta no dio permiso para esto. Hay que volver a conectarla y aceptar todos los permisos.", { permanente: true });
  if([4, 17, 32, 613, 80002].indexOf(c) >= 0 || estado === 429) return new ErrorRed("La red pidió esperar un poco.");
  if(c === 9 || sub === 2207042) return new ErrorRed("La cuenta llegó al máximo de publicaciones de hoy.", { permanente: true });
  if(sub === 2207027 || c === 9007) return new ErrorRed("La red todavía está preparando el archivo.");
  if(estado >= 500 || c === 1 || c === 2) return new ErrorRed("La red no respondió bien.", { contesto: false });
  return new ErrorRed("La red no lo aceptó: " + (detalle || "sin detalle") + ".", { permanente: true });
}

// Devuelve pedir(metodo, url, token, campos, cabeceras). Los campos vacíos no se mandan.
function crearPedir(traer){
  return async function pedir(metodo, url, token, campos, cabeceras){
    const datos = new URLSearchParams();
    Object.keys(campos || {}).forEach(function(k){
      const v = campos[k];
      if(v !== undefined && v !== null && v !== "") datos.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    });
    const opciones = { method: metodo, headers: Object.assign({}, token ? { Authorization: "Bearer " + token } : {}, cabeceras || {}), signal: AbortSignal.timeout(25000) };
    if(metodo === "GET"){ if([...datos].length) url += (url.indexOf("?") < 0 ? "?" : "&") + datos; }
    else opciones.body = datos;
    let r, j;
    try{ r = await traer(url, opciones); j = await r.json(); }
    catch(e){ throw new ErrorRed("No hubo respuesta de la red.", { contesto: false }); }
    if(!r.ok || (j && j.error)) throw traducir(r.status, (j && j.error) || {});
    return j || {};
  };
}

module.exports = { crearPedir: crearPedir, ErrorRed: ErrorRed, traducir: traducir };
