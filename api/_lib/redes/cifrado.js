// Cifrado de credenciales y sello de aprobación del publicador.
//
// La clave sale de META_APP_SECRET, que vive solo en Vercel: sin él, lo que hay en la tabla
// conexiones_redes es texto ilegible. Si un día se cambia ese secreto, se vuelven a conectar las
// cuentas y a aprobar lo pendiente.

const crypto = require("crypto");

function claveMaestra(secreto){
  const s = String(secreto || "").trim();
  return s.length < 32 ? null : Buffer.from(crypto.hkdfSync("sha256", s, Buffer.alloc(0), "lomaz-publicador", 32)).toString("base64");
}

function claves(clave){
  const maestra = Buffer.from(String(clave || ""), "base64");
  if(maestra.length !== 32) throw new Error("Falta la clave del publicador (META_APP_SECRET en Vercel).");
  const derivar = function(uso){ return Buffer.from(crypto.hkdfSync("sha256", maestra, Buffer.alloc(0), "lomaz-publicador:" + uso, 32)); };
  return { cifrar: derivar("credenciales"), firmar: derivar("sello") };
}

// «contexto» (la red) queda amarrado al cifrado: la credencial de una red no sirve en la fila de otra.
function cifrar(texto, clave, contexto){
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", claves(clave).cifrar, iv);
  c.setAAD(Buffer.from(String(contexto || "")));
  const cuerpo = Buffer.concat([c.update(String(texto), "utf8"), c.final()]);
  return "v1." + [iv, c.getAuthTag(), cuerpo].map(function(b){ return b.toString("base64url"); }).join(".");
}

function descifrar(guardado, clave, contexto){
  const p = String(guardado || "").split(".");
  if(p[0] !== "v1" || p.length !== 4) throw new Error("La credencial guardada no se puede leer.");
  const d = crypto.createDecipheriv("aes-256-gcm", claves(clave).cifrar, Buffer.from(p[1], "base64url"), { authTagLength: 16 });
  d.setAAD(Buffer.from(String(contexto || "")));
  d.setAuthTag(Buffer.from(p[2], "base64url"));
  return Buffer.concat([d.update(Buffer.from(p[3], "base64url")), d.final()]).toString("utf8");
}

function firmar(texto, clave){ return crypto.createHmac("sha256", claves(clave).firmar).update(String(texto)).digest("base64url"); }

function iguales(a, b){
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Todo lo que el público va a ver, más la cuenta y la hora. Si cambia una coma, el sello no coincide.
function contenido(pub, cuentaId){
  return JSON.stringify([
    "v1", pub.id, pub.red, String(cuentaId), pub.formato, pub.texto || "", pub.comentario || "",
    (pub.archivos || []).map(function(a){ return [a.ruta, a.tipo, a.alt || ""]; }),
    pub.portada || "", pub.destino_url || "", new Date(pub.programada_para).toISOString()
  ]);
}
function sellar(pub, cuentaId, clave){ return firmar(contenido(pub, cuentaId), clave); }
function selloValido(pub, cuentaId, clave){ return iguales(pub.sello, sellar(pub, cuentaId, clave)); }

// Pase de 10 minutos para el viaje a Meta o Threads y de vuelta (dice qué administrador lo pidió).
function pase(datos, clave, ahora){
  const cuerpo = Buffer.from(JSON.stringify(Object.assign({}, datos, { exp: ahora.getTime() + 600000 }))).toString("base64url");
  return cuerpo + "." + firmar("pase:" + cuerpo, clave);
}
function leerPase(texto, clave, ahora){
  const p = String(texto || "").split(".");
  if(p.length !== 2 || !iguales(p[1], firmar("pase:" + p[0], clave))) return null;
  let d; try{ d = JSON.parse(Buffer.from(p[0], "base64url").toString("utf8")); }catch(e){ return null; }
  return d && d.exp > ahora.getTime() ? d : null;
}

module.exports = { claveMaestra: claveMaestra, cifrar: cifrar, descifrar: descifrar, sellar: sellar, selloValido: selloValido, iguales: iguales, pase: pase, leerPase: leerPase };
