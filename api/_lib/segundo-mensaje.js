// Segundo intento de Lomi (Salomón, 22 dic 2026): si 2 horas después del primer mensaje el cliente no
// ha contestado, Lomi le vuelve a escribir una sola vez («de pronto en ese momento no tenía tiempo»).
// Si tampoco contesta en las 24 horas siguientes, el lead queda marcado «Sin respuesta» en su
// historial: no se borra, y si escribe después Lomi lo atiende como siempre.
//
// No se le escribe otra vez si: ya contestó, alguien del equipo ya lo atendió, el lead está cerrado o
// descartado, o no tiene celular. Corre con el primer mensaje automático (primeros-auto.js), de
// 7 a. m. a 9 p. m., y solo cuando Meta aprobó la plantilla «segundo_mensaje_interesado».

const { celular, primerNombre, inmuebleEnFrase, inmuebleDeGuion } = require("./primer-mensaje.js");

const PLANTILLA_SEGUNDO = "segundo_mensaje_interesado";
const HORA = 3600000;
const ESPERA_SEGUNDO = 2 * HORA;     // del primer mensaje al segundo
const ESPERA_SIN_RESPUESTA = 24 * HORA; // del segundo mensaje a «Sin respuesta»

function textoSegundo(nombre, inmueble){
  return "Hola " + nombre + ", te escribo de nuevo de LoMaz Home por " + inmueble + ". ¿Alcanzaste a ver la información? " +
    "Si te interesa, cuéntame si te queda mejor la visita entre semana o el fin de semana.";
}

// dep: { repo, enviarWhatsapp, ahora() }
// repo: avisosEntre, avisoYaEnviado, contactoPorId, inmueble, clienteEscribioDesde, equipoActuoDesde,
//       conversacionDeContacto, guardarMensaje, anotarContacto
function crearSegundoMensaje(dep){
  const repo = dep.repo;
  const ahora = dep.ahora || function(){ return new Date(); };

  return async function correr(opciones){
    const puedeEnviar = !!(opciones && opciones.puedeEnviar);
    const t = ahora().getTime();
    const iso = function(ms){ return new Date(ms).toISOString(); };
    const r = { segundos: 0, sin_respuesta: 0 };

    if(puedeEnviar){
      const primeros = await repo.avisosEntre("primer_mensaje", iso(t - 26 * HORA), iso(t - ESPERA_SEGUNDO), 30);
      for(const a of primeros){
        const id = a.contacto_id;
        if(await repo.avisoYaEnviado(id, "segundo_mensaje") || await repo.avisoYaEnviado(id, "sin_whatsapp")) continue;
        const c = await repo.contactoPorId(id);
        if(!c || c.tipo === "propietario" || c.etapa === "perdido" || c.etapa === "cerrado") continue;
        if(await repo.clienteEscribioDesde(id, a.created_at) || await repo.equipoActuoDesde(id, a.created_at)) continue;
        const destino = celular(c.telefono);
        if(!destino) continue;
        const p = c.propiedad_id ? await repo.inmueble(c.propiedad_id) : null;
        const nombre = primerNombre(c.nombre) || "qué tal";
        const inmueble = p ? inmuebleEnFrase(p) : (inmuebleDeGuion(c.primer_mensaje) || "el inmueble");
        let ids;
        try{ ids = await dep.enviarWhatsapp(destino, [{ tipo: "plantilla", nombre: PLANTILLA_SEGUNDO, idioma: "es", parametros: [nombre, inmueble] }]); }
        catch(e){
          console.error("segundo-mensaje:", String(e && e.message || "").slice(0, 120));
          if(/132001|does not exist|template/i.test(String(e && e.message))) break; // plantilla no disponible: no se insiste
          continue;
        }
        const texto = textoSegundo(nombre, inmueble);
        try{
          const conv = await repo.conversacionDeContacto(id);
          if(conv) await repo.guardarMensaje({ conversacion_id: conv.id, direccion: "salida", tipo: "plantilla", contenido: texto, procesado: true, herramienta_usada: "auto:segundo_mensaje" });
        }catch(e){ console.error("segundo-mensaje conversación:", String(e && e.message || "").slice(0, 80)); }
        await repo.anotarContacto(id, "Lomi le volvió a escribir por WhatsApp porque no contestó el primer mensaje en 2 horas: «" + texto + "»",
          { aviso: "segundo_mensaje", por: "auto", plantilla: PLANTILLA_SEGUNDO, wamid: (ids && ids[0]) || null });
        r.segundos++;
      }
    }

    const segundos = await repo.avisosEntre("segundo_mensaje", iso(t - 72 * HORA), iso(t - ESPERA_SIN_RESPUESTA), 30);
    for(const a of segundos){
      const id = a.contacto_id;
      if(await repo.avisoYaEnviado(id, "sin_respuesta")) continue;
      if(await repo.clienteEscribioDesde(id, a.created_at) || await repo.equipoActuoDesde(id, a.created_at)) continue;
      await repo.anotarContacto(id, "No contestó los 2 mensajes de Lomi. Queda «Sin respuesta»; si escribe después, Lomi lo atiende.", { aviso: "sin_respuesta", por: "auto" });
      r.sin_respuesta++;
    }
    return r;
  };
}

module.exports = { crearSegundoMensaje, textoSegundo, PLANTILLA_SEGUNDO, ESPERA_SEGUNDO, ESPERA_SIN_RESPUESTA };
