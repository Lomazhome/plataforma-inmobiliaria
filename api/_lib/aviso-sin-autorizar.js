// Aviso al asesor cuando el cliente le contesta a Lomi pero no toca «Autorizo» (Salomón, 26 dic 2026:
// «tengo unos contactos que aparecen que se han atendido y resulta que ni siquiera me ha llegado un
// mensaje. Lomi no me lo ha enviado»). Antes, sin autorización Lomi no le pasaba el lead a nadie y la
// conversación se quedaba quieta.
//
// Cómo corre: con el primer mensaje automático (primeros-auto.js), cada 5 minutos de 7 a. m. a 9 p. m.
// Busca conversaciones de Lomi que siguen esperando la autorización de datos, en las que el cliente
// escribió y lleva ESPERA sin escribir más. Le manda al asesor del inmueble la plantilla ya aprobada
// «lead_lomi_asesor» (la misma del aviso de leads, con el botón a la ficha) y a Angélica
// «lead_lomi_angelica», como cualquier lead que Lomi pasa. Una sola vez por contacto.
//
// Sin la autorización, el aviso lleva lo mínimo para que el equipo actúe: el primer nombre, el inmueble
// y que contestó pero no ha autorizado. No lleva lo que escribió en el chat ni el teléfono: eso está en la
// ficha, que solo abre el equipo con su sesión. Al cliente no se le escribe nada nuevo.
//
// No avisa cuando:
//   · el cliente tocó «No autorizo» (la autorización ya no está pendiente: se respeta su respuesta);
//   · el lead llegó antes del 22 dic 2026 a la 1:37 p. m. (regla de Salomón: empezar desde el presente);
//   · ya hubo un aviso de Lomi («lomi», «sin_autorizar») para ese contacto;
//   · alguien del equipo ya le escribió por la Bandeja o anotó «Le escribí» / «Lo llamé»;
//   · el lead está descartado.

const { celular } = require("./aviso-asesor.js");
const { envio } = require("./entregas-avisos.js");
const { esIntento } = require("../../lomaz-recorrido.js");

const ANGELICA_ID = "49002dcd-76db-428e-b379-d510b522b984";
const PLANTILLA_ASESOR = "lead_lomi_asesor";
const PLANTILLA_ANGELICA = "lead_lomi_angelica";
const MIN = 60000, HORA = 60 * MIN;
const ESPERA = 30 * MIN;          // tiempo sin que el cliente escriba ni autorice antes de avisar
const BUSCAR = 24 * HORA;         // cuánto hacia atrás se miran las conversaciones
const DESDE_MINIMO = "2026-12-22T18:37:00Z"; // 22 dic 2026, 1:37 p. m. de Bogotá
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MOTIVO = "le contestó a Lomi, pero no ha autorizado sus datos";

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 300); }
function bog(iso){ return new Date(new Date(iso).getTime() - 5 * HORA); }
function fecha(iso){ const d = bog(iso); return d.getUTCDate() + " " + MESES[d.getUTCMonth()]; }
function hora(iso){ const d = bog(iso); let h = d.getUTCHours(); const m = String(d.getUTCMinutes()).padStart(2, "0"); const pm = h >= 12; h = h % 12 || 12; return h + ":" + m + (pm ? " p. m." : " a. m."); }
function primerNombre(n){ return limpio(n, 80).split(" ")[0] || "Cliente"; }

function resumenDe(ultimaEntrada){
  return limpio("Le contestó a Lomi el " + fecha(ultimaEntrada) + " a las " + hora(ultimaEntrada) +
    ", pero todavía no toca «Autorizo». Lomi no le pasa la conversación ni guarda más datos hasta que autorice. Abre la ficha para ver cómo seguir.", 600);
}

// ¿Alguien del equipo ya le escribió de verdad? (abrir WhatsApp desde un botón no cuenta)
function equipoEscribio(acts, msgs){
  if((msgs || []).some(function(m){ return m.direccion === "salida" && /^equipo:/.test(m.herramienta_usada || ""); })) return true;
  return (acts || []).some(function(a){ return a.usuario_id && /^(whatsapp|llamada|correo)$/.test(a.tipo || "") && !esIntento(a); });
}

// dep: { repo, enviarWhatsapp, ahora(), angelicaId }
// repo: conversacionesSinAutorizar(desde, tope), mensajesDe(convId), contactoPorId, actividadesDe(contactoId),
//       avisoYaEnviado, inmueble, asesor, anotarContacto, actualizarContacto?
function crearAvisoSinAutorizar(dep){
  const repo = dep.repo;
  const ahora = dep.ahora || function(){ return new Date(); };
  const angelicaId = dep.angelicaId || ANGELICA_ID;

  return async function correr(opciones){
    const puedeEnviar = !!(opciones && opciones.puedeEnviar);
    const r = { sin_autorizar: 0, avisados: 0 };
    if(!puedeEnviar || !repo.conversacionesSinAutorizar) return r;
    const t = ahora().getTime();
    const desde = new Date(Math.max(t - BUSCAR, Date.parse(DESDE_MINIMO))).toISOString();
    const convs = await repo.conversacionesSinAutorizar(desde, 30);
    for(const v of convs){
      const datos = v.datos || {};
      if(!datos.autorizacion_pendiente || v.atendido_por === "humano" || !v.contacto_id) continue;
      const msgs = await repo.mensajesDe(v.id);
      const entradas = msgs.filter(function(m){ return m.direccion === "entrada"; });
      if(!entradas.length) continue;
      const ultimo = msgs[msgs.length - 1];
      const ultEntrada = entradas[entradas.length - 1].created_at;
      if(t - new Date(ultimo.created_at).getTime() < ESPERA) continue; // la conversación sigue viva
      const c = await repo.contactoPorId(v.contacto_id);
      if(!c || new Date(c.created_at).getTime() < Date.parse(DESDE_MINIMO)) continue;
      if(c.etapa === "perdido" || c.etapa === "cerrado") continue;
      if(c.consent_at) continue; // ya autorizó por otra vía (formulario, enlace o a mano)
      if(await repo.avisoYaEnviado(c.id, "lomi") || await repo.avisoYaEnviado(c.id, "sin_autorizar")) continue;
      const acts = await repo.actividadesDe(c.id);
      if(equipoEscribio(acts, msgs)) continue;
      r.sin_autorizar++;

      const propId = v.propiedad_actual_id || c.propiedad_id;
      const ficha = propId ? await repo.inmueble(propId) : null;
      const titulo = ficha ? limpio(ficha.titulo || "inmueble " + ficha.id, 120) : "sin inmueble identificado";
      let asesorId = (ficha && ficha.asesor_id) || c.asesor_id || angelicaId;
      let asesor = await repo.asesor(asesorId);
      if(!asesor){ asesorId = angelicaId; asesor = await repo.asesor(angelicaId); }
      const esAngelica = asesorId === angelicaId;
      const nombreAsesor = esAngelica ? "Angélica" : (limpio(asesor && asesor.nombre_completo, 80).split(" ")[0] || "el asesor");
      const cliente = primerNombre(c.nombre);
      const envios = [];
      const numero = celular(asesor && asesor.telefono);
      if(numero){
        try{
          const ids = await dep.enviarWhatsapp(numero, [{ tipo: "plantilla", nombre: PLANTILLA_ASESOR, idioma: "es",
            parametros: [cliente, titulo, MOTIVO, resumenDe(ultEntrada), "en la ficha"], boton: String(c.id) }]);
          envios.push(envio(esAngelica ? "angelica" : "asesor", nombreAsesor, ids));
        }catch(e){ console.error("aviso-sin-autorizar:", String(e && e.message || "").slice(0, 120)); }
      }
      if(!esAngelica){
        const angelica = await repo.asesor(angelicaId);
        const numAng = celular(angelica && angelica.telefono);
        if(numAng){
          try{
            const ids = await dep.enviarWhatsapp(numAng, [{ tipo: "plantilla", nombre: PLANTILLA_ANGELICA, idioma: "es",
              parametros: [cliente, titulo, MOTIVO, nombreAsesor], boton: "r-" + c.id }]);
            envios.push(envio("angelica", "Angélica", ids));
          }catch(e){ console.error("aviso-sin-autorizar angélica:", String(e && e.message || "").slice(0, 120)); }
        }
      }
      const ok = envios.filter(Boolean);
      await repo.anotarContacto(c.id,
        (ok.length ? "Le contestó a Lomi pero no autorizó sus datos. Lomi se lo pasó a " + nombreAsesor + " por WhatsApp"
                   : "Le contestó a Lomi pero no autorizó sus datos. El aviso a " + nombreAsesor + " no salió; hay que revisarlo en Contactos") + ".",
        { aviso: "sin_autorizar", avisado: ok.length > 0, asesor_id: asesorId, envios: ok });
      if(ok.length) r.avisados++;
    }
    return r;
  };
}

module.exports = { crearAvisoSinAutorizar, resumenDe, equipoEscribio, ESPERA, BUSCAR, DESDE_MINIMO, MOTIVO };
