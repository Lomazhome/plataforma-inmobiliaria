// Aviso a Angélica cuando un lead que ya estaba en Contactos vuelve a escribir por un portal
// (Salomón, 23 dic 2026, caso de Juan Camilo): «que Lomi le comente a Angélica que llegó esta
// persona y que está escribiendo y que ya nos haya contactado en tal fecha por tal inmueble», y que
// Lomi no le escribe «por esa razón y que si ella lo quiere volver a contactar, entonces que le haga».
//
// Cómo corre: con el primer mensaje automático (primeros-auto.js), cada 5 minutos de 7 a. m. a 9 p. m.
// Busca en el historial las líneas «Volvió a escribir por …» que deja la rutina de portales
// (registrar_lead_portal) y le manda a Angélica un WhatsApp con la plantilla ya aprobada
// «lead_lomi_asesor» (la misma del aviso de leads), con el botón a la ficha. Al cliente no se le escribe.
//
// No avisa cuando:
//   · el «volvió a escribir» llegó menos de 30 minutos después de que se creó el lead: los portales a
//     veces mandan el mismo correo dos veces en segundos, y ese lead es nuevo (Lomi lo atiende);
//   · el lead está eliminado (otra inmobiliaria, spam…);
//   · ya se le avisó a Angélica de ese lead en las últimas 6 horas (correo doble de un lead que vuelve);
//   · alguien del equipo ya le escribió o anotó algo en su ficha después de que volvió.

const { celular } = require("./aviso-asesor.js");
const { envio } = require("./entregas-avisos.js");

const ANGELICA_ID = "49002dcd-76db-428e-b379-d510b522b984";
const PLANTILLA = "lead_lomi_asesor";
const MIN = 60000, HORA = 60 * MIN;
const DOBLE_PORTAL = 30 * MIN;     // menos que esto desde que se creó el lead: es el correo doble del portal
const YA_AVISADO = 6 * HORA;       // un solo aviso por lead en este tiempo
const BUSCAR = 3 * HORA;           // cuánto hacia atrás se miran las líneas «Volvió a escribir»
const DESDE_MINIMO = "2026-12-23T05:00:00Z"; // arranca el 23 dic 2026 (hora de Bogotá); lo de antes no se avisa
const PORTALES = { metrocuadrado: "Metrocuadrado", fincaraiz: "Finca Raíz", ficha_propiedad: "la página" };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 300); }
function bog(iso){ const d = new Date(new Date(iso).getTime() - 5 * HORA); return d; }
function fecha(iso){ const d = bog(iso); return d.getUTCDate() + " " + MESES[d.getUTCMonth()]; }
function hora(iso){ const d = bog(iso); let h = d.getUTCHours(); const m = String(d.getUTCMinutes()).padStart(2, "0"); const pm = h >= 12; h = h % 12 || 12; return h + ":" + m + (pm ? " p. m." : " a. m."); }
// Lo que el cliente escribió, sacado de la línea del historial («…: mensaje»).
function mensajeDe(texto){ const m = String(texto || "").match(/^Volvió a escribir por [^:]*:\s*(.+)$/); return m ? limpio(m[1], 220) : ""; }

function textos(c, a, inmuebleAntes, inmuebleAhora){
  const portal = PORTALES[String((a.datos && a.datos.canal) || c.canal || "").toLowerCase()] || "un portal";
  const mismo = !inmuebleAhora || inmuebleAhora === inmuebleAntes;
  const motivo = "volvió a escribir; ya nos había contactado el " + fecha(c.created_at) +
    (inmuebleAntes ? (mismo ? " por este mismo inmueble" : " por otro inmueble: " + inmuebleAntes) : "");
  const escribio = mensajeDe(a.texto);
  const resumen = ["Escribió de nuevo por " + portal + " hoy " + fecha(a.created_at) + " a las " + hora(a.created_at) + (escribio ? ": «" + escribio + "»" : ""),
    "Lomi no le escribió porque ya estaba en Contactos. Si lo quieres volver a contactar, escríbele tú"].join(". ") + ".";
  return { motivo: limpio(motivo, 200), resumen: limpio(resumen, 600), inmueble: inmuebleAhora || inmuebleAntes || "sin inmueble identificado" };
}

// dep: { repo, enviarWhatsapp, ahora(), angelicaId }
// repo: volvieronEntre, contactoPorId, inmueble, asesor, avisoDesde, equipoActuoDesde, anotarContacto
function crearAvisoVolvio(dep){
  const repo = dep.repo;
  const ahora = dep.ahora || function(){ return new Date(); };
  const angelicaId = dep.angelicaId || ANGELICA_ID;

  return async function correr(opciones){
    const puedeEnviar = !!(opciones && opciones.puedeEnviar);
    const r = { volvieron: 0, avisados: 0 };
    if(!puedeEnviar) return r;
    const t = ahora().getTime();
    const desde = new Date(Math.max(t - BUSCAR, Date.parse(DESDE_MINIMO))).toISOString();
    const hasta = new Date(t - 2 * MIN).toISOString(); // espera 2 minutos por si llega el correo doble
    if(desde >= hasta) return r;
    const lineas = await repo.volvieronEntre(desde, hasta, 30);
    let angelica = null;
    for(const a of lineas){
      if(/sigue eliminado/.test(a.texto || "")) continue;
      const c = await repo.contactoPorId(a.contacto_id);
      if(!c) continue;
      if(new Date(a.created_at).getTime() - new Date(c.created_at).getTime() < DOBLE_PORTAL) continue;
      if(c.etapa === "perdido" && /^Descartado/.test(c.motivo_perdida || "")) continue;
      // Lead nuevo de las últimas 2 horas: lo atiende Lomi con su primer mensaje; no es «volver».
      if(c.etapa === "nuevo" && new Date(a.created_at).getTime() - new Date(c.created_at).getTime() < 2 * HORA) continue;
      // Si alguien del equipo ya le escribió o anotó algo después de que volvió, no hace falta el aviso.
      if(repo.equipoActuoDesde && await repo.equipoActuoDesde(c.id, a.created_at)) continue;
      if(await repo.avisoDesde(c.id, "volvio_a_escribir", new Date(new Date(a.created_at).getTime() - YA_AVISADO).toISOString())) continue;
      r.volvieron++;
      const pidAhora = a.datos && a.datos.propiedad_id;
      const pAntes = c.propiedad_id ? await repo.inmueble(c.propiedad_id) : null;
      const pAhora = pidAhora && String(pidAhora) !== String(c.propiedad_id || "") ? await repo.inmueble(pidAhora) : pAntes;
      const x = textos(c, a, pAntes && limpio(pAntes.titulo, 120), pAhora && limpio(pAhora.titulo, 120));
      if(!angelica) angelica = await repo.asesor(angelicaId);
      const numero = celular(angelica && angelica.telefono);
      const envios = [];
      if(numero){
        try{
          const ids = await dep.enviarWhatsapp(numero, [{ tipo: "plantilla", nombre: PLANTILLA, idioma: "es",
            parametros: [limpio(c.nombre, 80) || "Cliente sin nombre", x.inmueble, x.motivo, x.resumen, limpio(c.telefono, 30) || "sin celular"], boton: String(c.id) }]);
          envios.push(envio("angelica", "Angélica", ids));
        }catch(e){ console.error("volvio-a-escribir:", String(e && e.message || "").slice(0, 120)); }
      }
      await repo.anotarContacto(c.id,
        (envios.length ? "Lomi le avisó a Angélica por WhatsApp que volvió a escribir" : "Volvió a escribir, pero el aviso a Angélica no salió; hay que revisarlo en Contactos") +
          ". Lomi no le escribe porque ya estaba en Contactos; si Angélica quiere, lo vuelve a contactar.",
        { aviso: "volvio_a_escribir", de: a.id || null, avisado: envios.length > 0, envios: envios.filter(Boolean) });
      if(envios.length) r.avisados++;
    }
    return r;
  };
}

module.exports = { crearAvisoVolvio, textos, mensajeDe, DOBLE_PORTAL, YA_AVISADO, DESDE_MINIMO };
