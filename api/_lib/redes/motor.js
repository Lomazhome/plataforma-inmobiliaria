// El motor: toma lo que ya fue aprobado y le llegó la hora, y lo publica paso a paso.
//
// Tres promesas:
//   1. Nada sale sin aprobación: antes de publicar se vuelve a calcular el sello.
//   2. Nada sale dos veces: si la conexión se corta justo al publicar, no se reintenta a ciegas.
//      Se le pregunta a la red si salió y, si no se sabe, queda «por revisar».
//   3. Nada sale tarde: si pasaron más de 6 horas de la hora acordada, se pregunta antes.

const cifrado = require("./cifrado.js");
const { ErrorRed } = require("./pedir.js");

const TARDE = 6 * 3600000, APARTADO = 4 * 60000, INTENTOS = 5;

function crearMotor(d){
  // d = { datos, redes: {instagram, facebook, threads}, clave, ahora(), esperar(ms), presupuesto }
  const ahora = d.ahora || function(){ return new Date(); };
  const esperar = d.esperar || function(ms){ return new Promise(function(ok){ setTimeout(ok, ms); }); };

  async function cerrar(id, cambios){ return d.datos.cambiar(id, Object.assign({ tomada_hasta: null }, cambios)); }

  async function terminar(ctx, id){
    const cambios = { estado: "publicada", publicacion_id: id || null, publicada_en: ahora().toISOString(), error: null };
    // Primero queda escrito que salió; lo demás es adorno y si falla no la daña.
    await d.datos.cambiar(ctx.pub.id, cambios);
    const extra = {}, avance = Object.assign({}, ctx.avance);
    if(id){
      try{ extra.enlace = (await ctx.red.enlace(ctx, id)) || null; }catch(e){}
      if(ctx.pub.comentario && ctx.red.comentar && !avance.comentario){
        try{ avance.comentario = await ctx.red.comentar(ctx, id, ctx.pub.comentario); }
        catch(e){ extra.error = "Salió, pero falta el primer comentario: " + e.message; }
      }
    }
    await cerrar(ctx.pub.id, Object.assign(extra, { avance: avance }));
    return "publicada";
  }

  async function una(id, limite){
    const t = ahora();
    const pub = await d.datos.tomar(id, t.toISOString(), new Date(t.getTime() + APARTADO).toISOString());
    if(!pub) return "ocupada";
    const ctx = { pub: pub, avance: pub.avance || {}, red: d.redes[pub.red] };
    try{
      const con = await d.datos.conexion(pub.red);
      if(!con || con.estado !== "activa"){ await cerrar(id, { estado: "fallida", error: "La cuenta no está conectada." }); return "fallida"; }
      if(!cifrado.selloValido(pub, con.cuenta_id, d.clave)){
        await cerrar(id, { estado: "por_aprobar", sello: null, aprobada_por: null, aprobada_en: null, avance: {}, error: "Algo cambió después de la aprobación. Hay que aprobarla de nuevo." });
        return "por_aprobar";
      }
      ctx.cuenta = con.cuenta_id;
      ctx.token = cifrado.descifrar(con.credencial, d.clave, pub.red);
      ctx.url = function(ruta){ return d.datos.enlaceTemporal(ruta, 7200); };

      // ¿La vez pasada se cortó justo al publicar?
      if(ctx.avance.publicando){
        const salio = await ctx.red.salio(ctx);
        if(salio === true) return await terminar(ctx, null);
        await cerrar(id, { estado: "por_revisar", error: "Se cortó la conexión al publicar. Mira la cuenta: si no salió, vuelve a aprobarla." });
        return "por_revisar";
      }
      if(!Object.keys(ctx.avance).length && t.getTime() - new Date(pub.programada_para).getTime() > TARDE){
        await cerrar(id, { estado: "por_revisar", error: "Se pasó la hora y no salió. Elige otra hora y apruébala." });
        return "por_revisar";
      }

      // Preparar y esperar a que la red procese el archivo, hasta donde alcance el tiempo de esta vuelta.
      for(;;){
        if(!ctx.avance.contenedor && !ctx.avance.video && !ctx.avance.fotos && !ctx.avance.directo){
          ctx.avance = await ctx.red.preparar(ctx);
          await d.datos.cambiar(id, { avance: ctx.avance });
        }
        const preparado = ctx.avance.contenedor || ctx.avance.video || ctx.avance.fotos || ctx.avance.directo;
        if(preparado && await ctx.red.lista(ctx)) break;
        if(ahora().getTime() + 8000 > limite){ await cerrar(id, {}); return "procesando"; }
        await esperar(5000);
      }

      ctx.avance = Object.assign({}, ctx.avance, { publicando: true });
      await d.datos.cambiar(id, { avance: ctx.avance });
      let publicacionId;
      try{ publicacionId = await ctx.red.publicar(ctx); }
      catch(e){
        // Si la red contestó «no», no salió. Si no contestó, no se sabe: se deja la marca puesta.
        if(e instanceof ErrorRed && e.contesto) ctx.avance.publicando = false;
        throw e;
      }
      return await terminar(ctx, publicacionId);
    }catch(e){
      const deRed = e instanceof ErrorRed, intentos = (pub.intentos || 0) + 1;
      if(!deRed) console.error("publicador:", pub.red, pub.id, e && e.message);
      if(deRed && e.sesion) await d.datos.cambiarConexion(pub.red, { estado: "vencida", credencial: "" });
      const avance = Object.assign({}, ctx.avance);
      if(!avance.publicando) delete avance.publicando;
      if((deRed && e.permanente) || (intentos >= INTENTOS && !avance.publicando)){
        await cerrar(id, { estado: "fallida", intentos: intentos, error: deRed ? e.message : "Hubo un problema en la plataforma.", avance: {} });
        return "fallida";
      }
      await cerrar(id, { intentos: intentos, error: deRed ? e.message : null, avance: e.reempezar ? {} : avance });
      return "reintentar";
    }
  }

  return {
    async avanzar(){
      const limite = ahora().getTime() + (d.presupuesto || 50000), salida = {};
      const lista = await d.datos.pendientes(ahora().toISOString());
      // A la vez, porque son redes distintas y casi todo el tiempo es esperar a que procesen el video.
      await Promise.all(lista.map(async function(x){ salida[x.id] = await una(x.id, limite); }));
      return salida;
    }
  };
}

module.exports = { crearMotor: crearMotor };
