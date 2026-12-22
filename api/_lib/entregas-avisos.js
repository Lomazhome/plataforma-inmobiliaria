// ¿Le llegó de verdad al asesor y a Angélica el WhatsApp con el lead?
//
// Cada aviso que Lomi manda (al pasar un lead, o cuando al cliente no se le puede escribir) guarda
// en el historial del contacto la lista de envíos: a quién, y el id que Meta le dio al mensaje.
// Meta después avisa si el mensaje se entregó, se leyó o no llegó (api/meta-webhook.js); aquí se
// anota eso en el mismo aviso, para que en Contactos y en Seguimiento se vea:
//   «… Entrega: Salomón, leído; Angélica, entregado.»
// Si a un asesor no le llega, queda escrito, para que alguien lo llame.

const ORDEN = { enviado: 0, entregado: 1, leido: 2, no_llego: 3 };
const PALABRA = { enviado: "enviado", entregado: "entregado", leido: "leído", no_llego: "no le llegó" };

// Lo que se guarda por cada WhatsApp que salió bien: { para, nombre, wamid, estado }.
function envio(para, nombre, ids){
  const wamid = Array.isArray(ids) ? ids[0] : ids;
  return wamid ? { para: para, nombre: nombre, wamid: String(wamid), estado: "enviado" } : null;
}

function lineaEntrega(envios){
  const partes = (envios || []).filter(function(x){ return x && x.estado && x.estado !== "enviado"; })
    .map(function(x){ return x.nombre + ", " + PALABRA[x.estado]; });
  return partes.length ? " Entrega: " + partes.join("; ") + "." : "";
}

// dep: { repo } con avisoPorWamid(wamid) y cambiarAviso(id, datosAntes, cambios)
function crearRegistroEntregas(dep){
  const repo = dep.repo;
  return async function registrar(estados){
    let n = 0;
    for(const st of (estados || [])){
      for(let intento = 0; intento < 3; intento++){
        const a = await repo.avisoPorWamid(st.idMensaje);
        if(!a || !a.datos || !Array.isArray(a.datos.envios)) break;
        const envios = a.datos.envios.map(function(x){ return Object.assign({}, x); });
        const uno = envios.find(function(x){ return x.wamid === st.idMensaje; });
        if(!uno || (ORDEN[st.estado] || 0) <= (ORDEN[uno.estado] || 0)) break; // nada nuevo
        uno.estado = st.estado;
        if(st.codigo) uno.codigo = st.codigo;
        const base = a.datos.texto_base || a.texto || "";
        const datos = Object.assign({}, a.datos, { envios: envios, texto_base: base });
        if(await repo.cambiarAviso(a.id, a.datos, { datos: datos, texto: (base + lineaEntrega(envios)).slice(0, 1000) })){ n++; break; }
        // Otro aviso de Meta cambió esta misma fila al mismo tiempo: se vuelve a leer.
      }
    }
    return n;
  };
}

module.exports = { crearRegistroEntregas: crearRegistroEntregas, envio: envio, lineaEntrega: lineaEntrega };
