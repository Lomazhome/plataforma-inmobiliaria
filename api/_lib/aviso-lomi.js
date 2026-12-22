// Aviso cuando Lomi ya filtró al cliente y pasa la conversación al equipo (herramienta
// «pasar_a_humano»). Salomón lo pidió así el 18 dic 2026: Lomi contesta y filtra; cuando ya
// filtró, le pasa el lead al asesor del inmueble y le avisa a Angélica de lo que se hizo.
//
// Sale así:
//   · Asesor del inmueble: WhatsApp con la plantilla «lead_lomi_asesor» y correo (función
//     «avisar-asesor»). Si el inmueble no tiene asesor, o es un propietario que quiere vender o
//     arrendar, el lead va a Angélica (regla de Salomón del 16 dic 2026).
//   · Angélica: WhatsApp con la plantilla «lead_lomi_angelica», con lo que hizo Lomi y a quién
//     se lo pasó. Si Angélica ya es la encargada, recibe un solo aviso.
// Mientras Meta no apruebe las plantillas, el WhatsApp falla sin frenar nada y el aviso al asesor
// sale solo por correo. Lo que pasó queda en el historial del contacto.

const { celular } = require("./aviso-asesor.js");
const { envio } = require("./entregas-avisos.js");

const ANGELICA_ID = "49002dcd-76db-428e-b379-d510b522b984";
const PLANTILLA_ASESOR = "lead_lomi_asesor";
const PLANTILLA_ANGELICA = "lead_lomi_angelica";

const MOTIVOS = {
  negociacion: "quiere negociar o hacer una oferta",
  persona: "pidió hablar con una persona",
  dato_faltante: "pidió un dato que Lomi no tiene",
  propietario: "es propietario y quiere vender o arrendar",
  visita: "quiere agendar una visita",
  molesto: "está molesto",
  otro: "necesita atención del equipo"
};

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 300); }

// dep: { repo, enviarWhatsapp(destino, salidas), enviarCorreo(contactoId, propiedadId), angelicaId }
function crearAvisoLomi(dep){
  const repo = dep.repo;
  const angelicaId = dep.angelicaId || ANGELICA_ID;

  return async function avisar(conv){
    if(!conv) return { canales: [] };
    const datos = conv.datos || {};
    const motivo = MOTIVOS[conv.motivo_humano] || MOTIVOS.otro;
    const resumen = limpio(datos.resumen_humano || "", 500) || "Sin resumen.";
    const cliente = limpio(datos.nombre || conv.nombre || "Cliente sin nombre", 80);
    const telefono = conv.canal === "whatsapp" ? "+" + String(conv.id_externo || "").replace(/\D/g, "") : "—";

    const ficha = conv.propiedad_actual_id ? await repo.inmueble(conv.propiedad_actual_id) : null;
    const titulo = ficha ? limpio(ficha.titulo || "inmueble " + ficha.id, 120) : "sin inmueble identificado";
    const esPropietario = conv.motivo_humano === "propietario";
    const asesorId = (!esPropietario && ((ficha && ficha.asesor_id) || conv.asesor_id)) || angelicaId;
    const asesor = await repo.asesor(asesorId);
    const angelica = asesorId === angelicaId ? asesor : await repo.asesor(angelicaId);
    const nombreAsesor = asesorId === angelicaId ? "Angélica" : (limpio(asesor && asesor.nombre_completo, 80).split(" ")[0] || "el equipo");
    const enlace = conv.contacto_id ? String(conv.contacto_id) : "";

    const canales = [];
    const envios = []; // id de Meta de cada WhatsApp, para anotar luego si se entregó (entregas-avisos.js)
    const intentos = [];

    // 1) Al asesor encargado (o a Angélica si el lead es suyo).
    const numAsesor = celular(asesor && asesor.telefono);
    if(numAsesor){
      intentos.push(dep.enviarWhatsapp(numAsesor, [{ tipo: "plantilla", nombre: PLANTILLA_ASESOR, idioma: "es", parametros: [cliente, titulo, motivo, resumen, telefono], boton: enlace || "-" }])
        .then(function(ids){ canales.push("WhatsApp a " + nombreAsesor); envios.push(envio("asesor", nombreAsesor, ids)); }));
    }
    if(conv.contacto_id && ficha && !esPropietario){
      intentos.push(dep.enviarCorreo(conv.contacto_id, ficha.id).then(function(){ canales.push("correo a " + nombreAsesor); }));
    }

    // 2) A Angélica, para que esté enterada (si no fue ella la que recibió el lead).
    const numAngelica = celular(angelica && angelica.telefono);
    if(numAngelica && asesorId !== angelicaId){
      intentos.push(dep.enviarWhatsapp(numAngelica, [{ tipo: "plantilla", nombre: PLANTILLA_ANGELICA, idioma: "es", parametros: [cliente, titulo, motivo, nombreAsesor], boton: enlace ? "r-" + enlace : "-" }]) // abre el recorrido del lead en Seguimiento
        .then(function(ids){ canales.push("WhatsApp a Angélica"); envios.push(envio("angelica", "Angélica", ids)); }));
    }

    const r = await Promise.allSettled(intentos);
    r.forEach(function(x){ if(x.status === "rejected") console.error("aviso-lomi:", x.reason && x.reason.message); });

    if(conv.contacto_id){
      await repo.anotarContacto(conv.contacto_id,
        canales.length ? "Lomi pasó el lead a " + nombreAsesor + " (" + motivo + "). Avisos: " + canales.join(", ") + "."
                       : "Lomi pasó el lead a " + nombreAsesor + " (" + motivo + "), pero ningún aviso salió. Hay que contactarlo desde aquí.",
        { aviso: canales.length ? "lomi" : "fallido", asesor_id: asesorId, propiedad_id: ficha ? String(ficha.id) : null, canales: canales, envios: envios.filter(Boolean) });
    }
    return { canales: canales, asesorId: asesorId };
  };
}

module.exports = { crearAvisoLomi: crearAvisoLomi, ANGELICA_ID: ANGELICA_ID, PLANTILLA_ASESOR: PLANTILLA_ASESOR, PLANTILLA_ANGELICA: PLANTILLA_ANGELICA, MOTIVOS: MOTIVOS };
