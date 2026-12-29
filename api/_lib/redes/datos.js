// Lo que el publicador lee y escribe en Supabase, con la llave de servicio (solo en el servidor).

const { SUPABASE_URL } = require("../supabase-servidor.js");
const e = encodeURIComponent;
const DEPOSITO = "piezas-redes";

function crearDatos(clave, opciones){
  opciones = opciones || {};
  const base = opciones.base || SUPABASE_URL, traer = opciones.traer || fetch;
  async function pedir(metodo, ruta, cuerpo, prefer){
    const h = { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" };
    if(prefer) h.Prefer = prefer;
    const r = await traer(base + ruta, { method: metodo, headers: h, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    const t = await r.text();
    if(!r.ok){ const err = new Error("Supabase " + metodo + " " + ruta.split("?")[0] + " → " + r.status + ": " + t.slice(0, 200)); err.estado = r.status; throw err; }
    return t ? JSON.parse(t) : null;
  }
  const T = "/rest/v1/publicaciones_redes", C = "/rest/v1/conexiones_redes";
  const cambiar = function(filtro, cambios){ return pedir("PATCH", T + "?" + filtro, Object.assign({ updated_at: new Date().toISOString() }, cambios), "return=representation"); };

  return {
    // ---- quién es ----
    async persona(id){
      const p = ((await pedir("GET", "/rest/v1/perfiles_usuarios?id=eq." + e(id) + "&select=id,rol_id,activo")) || [])[0];
      if(!p || p.activo === false) return null;
      const m = await pedir("GET", "/rest/v1/marketing_equipo?usuario_id=eq." + e(id) + "&select=usuario_id");
      return m && m.length ? p : null;
    },
    // ---- conexiones ----
    async conexion(red){ return ((await pedir("GET", C + "?red=eq." + e(red) + "&select=*")) || [])[0] || null; },
    async conexiones(){ return pedir("GET", C + "?select=red,cuenta_id,cuenta_nombre,vence_en,estado,conectada_en"); },
    async guardarConexion(fila){ await pedir("POST", C + "?on_conflict=red", [fila], "resolution=merge-duplicates"); },
    async cambiarConexion(red, cambios){ await pedir("PATCH", C + "?red=eq." + e(red), Object.assign({ actualizada_en: new Date().toISOString() }, cambios)); },
    async borrarConexion(red){ await pedir("DELETE", C + "?red=eq." + e(red)); },
    // ---- publicaciones ----
    async publicacion(id){ return ((await pedir("GET", T + "?id=eq." + e(id) + "&select=*")) || [])[0] || null; },
    async dePieza(piezaId){ return pedir("GET", T + "?pieza_id=eq." + e(piezaId) + "&estado=neq.cancelada&select=*"); },
    async tablero(desde){ return pedir("GET", T + "?or=(estado.in.(por_aprobar,aprobada,publicando,por_revisar,fallida),programada_para.gte." + e(desde) + ")&estado=neq.cancelada&select=*&order=programada_para.asc&limit=300"); },
    async pendientes(ahora){ return pedir("GET", T + "?estado=in.(aprobada,publicando)&programada_para=lte." + e(ahora) + "&or=(tomada_hasta.is.null,tomada_hasta.lt." + e(ahora) + ")&select=id&order=programada_para.asc&limit=10"); },
    async crear(filas){ return pedir("POST", T, filas, "return=representation"); },
    // Cambia la fila solo si nadie la tocó desde que se leyó (misma updated_at). Devuelve la fila o null.
    async cambiarSiIgual(id, version, cambios){ return ((await cambiar("id=eq." + e(id) + "&updated_at=eq." + e(version), cambios)) || [])[0] || null; },
    async cambiar(id, cambios){ return ((await cambiar("id=eq." + e(id), cambios)) || [])[0] || null; },
    // Aparta la fila por unos minutos: si dos relojes coinciden, solo uno se la lleva.
    async tomar(id, ahora, hasta){ return ((await cambiar("id=eq." + e(id) + "&estado=in.(aprobada,publicando)&or=(tomada_hasta.is.null,tomada_hasta.lt." + e(ahora) + ")", { estado: "publicando", tomada_hasta: hasta })) || [])[0] || null; },
    async publicadasAntesDe(fecha){ return pedir("GET", T + "?estado=eq.publicada&publicada_en=lt." + e(fecha) + "&archivos=neq." + e("[]") + "&select=id,pieza_id,archivos,portada&limit=50"); },
    // ---- planificador y resultados ----
    async pieza(id){ return ((await pedir("GET", "/rest/v1/publicaciones_marketing?id=eq." + e(id) + "&select=id,titulo,fecha,hora,copy")) || [])[0] || null; },
    async paquetes(){ return pedir("GET", "/rest/v1/marketing_quincenas?select=url,paquete"); },
    async interesados(codigos){
      if(!codigos.length) return {};
      const f = await pedir("GET", "/rest/v1/contactos?utm_content=in.(" + codigos.map(function(c){ return e("pub-" + c); }).join(",") + ")&select=utm_content");
      return (f || []).reduce(function(m, x){ const c = x.utm_content.slice(4); m[c] = (m[c] || 0) + 1; return m; }, {});
    },
    async porCodigo(codigo){ return ((await pedir("GET", T + "?codigo=eq." + e(codigo) + "&select=destino_url,red,pieza_id,codigo")) || [])[0] || null; },
    async clic(codigo){ return ((await pedir("POST", "/rest/v1/rpc/publicador_clic", { p_codigo: codigo })) || [])[0] || null; },
    // ---- archivos ----
    async enlaceTemporal(ruta, segundos){
      const r = await pedir("POST", "/storage/v1/object/sign/" + DEPOSITO + "/" + String(ruta).split("/").map(e).join("/"), { expiresIn: segundos || 3600 });
      return base + "/storage/v1" + r.signedURL;
    },
    async borrarArchivos(rutas){ if(rutas.length) await pedir("DELETE", "/storage/v1/object/" + DEPOSITO, { prefixes: rutas }); }
  };
}

module.exports = { crearDatos: crearDatos };
