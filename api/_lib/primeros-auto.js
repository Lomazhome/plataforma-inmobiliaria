// Primer mensaje automático a cada lead nuevo por la línea de Lomi (301 344 0075).
//
// Salomón lo pidió el 21 dic 2026: Lomi atiende la entrada de los leads y Angélica solo los
// contacta cuando no se les puede escribir por WhatsApp o cuando Lomi ya hizo los filtros
// (ese segundo aviso lo manda api/_lib/aviso-lomi.js).
//
// Cómo corre: Supabase (pg_cron, función public.cron_primeros_mensajes) llama cada 5 minutos a
// api/mensajeria-simulador.js con { modo: "primeros_auto" } y la llave de servicio. En cada vuelta:
//   1. Solo de 7:00 a. m. a 9:00 p. m. (hora de Bogotá) y con WhatsApp encendido en el panel.
//   2. Solo si Meta ya aprobó las plantillas (primer mensaje con y sin video, y el aviso a Angélica).
//      Mientras no estén aprobadas no hace nada: el equipo sigue como hoy.
//   3. Toma los interesados en «nuevo» que llegaron en las últimas 2 horas (de madrugada, desde las
//      7:00 p. m. del día anterior) y con más de 5 minutos: la rutina de portales marca como
//      contestados, justo después de cargarlos, a los que Angélica ya les escribió.
//   4. Con celular: les manda el primer mensaje (api/_lib/primer-mensaje.js), pasan a «contactado»
//      y el seguimiento del día 0 queda hecho. Sin celular válido: le avisa a Angélica.
//   5. Si Meta después avisa que el mensaje no se entregó (número sin WhatsApp), el lead vuelve a
//      «nuevo» y le llega el aviso a Angélica (atenderFallidos, desde api/meta-webhook.js).
// Nunca se registran en los logs el teléfono, el texto ni el token.

const { crearPrimerMensaje, celular, PLANTILLA, PLANTILLA_VIDEO } = require("./primer-mensaje.js");
const avisoAsesor = require("./aviso-asesor.js");
const { envio } = require("./entregas-avisos.js");
const { crearSegundoMensaje, PLANTILLA_SEGUNDO } = require("./segundo-mensaje.js");
const { crearAvisoVolvio } = require("./volvio-a-escribir.js");
const { crearAvisoSinAutorizar } = require("./aviso-sin-autorizar.js");

const ANGELICA_ID = "49002dcd-76db-428e-b379-d510b522b984";
const PLANTILLA_AVISO = "lead_lomi_asesor";
const NECESARIAS = [PLANTILLA, PLANTILLA_VIDEO, PLANTILLA_AVISO];
const WABA_ID = "4068906433417191"; // cuenta de WhatsApp de la línea 301 344 0075
const GRAPH = "https://graph.facebook.com/v21.0";
const MIN = 60 * 1000;

const PORTALES = { metrocuadrado: "Metrocuadrado", fincaraiz: "Finca Raíz", ficha_propiedad: "la página" };

function limpio(t, max){ return String(t || "").replace(/\s+/g, " ").trim().slice(0, max || 200); }
function horaBogota(d){ return (d.getUTCHours() + 19) % 24; } // Bogotá = UTC-5, sin horario de verano

// Desde cuándo se buscan leads: 2 horas atrás; antes de las 9:00 a. m., desde las 7:00 p. m. de ayer.
function ventana(t){
  const hasta = new Date(t.getTime() - 5 * MIN);
  let desde = new Date(t.getTime() - 120 * MIN);
  if(horaBogota(t) < 9){
    const bog = new Date(t.getTime() - 5 * 60 * MIN); // reloj de Bogotá
    const medianoche = Date.UTC(bog.getUTCFullYear(), bog.getUTCMonth(), bog.getUTCDate()) + 5 * 60 * MIN;
    desde = new Date(medianoche - 5 * 60 * MIN); // 7:00 p. m. de ayer en Bogotá
  }
  return { desde: desde, hasta: hasta };
}

// ¿Meta ya aprobó la plantilla? Pregunta a la cuenta de WhatsApp de la línea.
function crearRevisorPlantillas(opciones){
  opciones = opciones || {};
  const pedir = opciones.fetch || fetch;
  const token = opciones.token || process.env.WA_TOKEN;
  const waba = opciones.waba || process.env.WA_WABA_ID || WABA_ID;
  return async function aprobada(nombre){
    if(!token) return false;
    const r = await pedir(GRAPH + "/" + waba + "/message_templates?fields=name,status,language&limit=20&name=" + encodeURIComponent(nombre), { headers: { Authorization: "Bearer " + token } });
    if(!r.ok) return false;
    const j = await r.json();
    return ((j && j.data) || []).some(function(p){ return p.name === nombre && p.status === "APPROVED"; });
  };
}

// Cuando a un lead no se le puede escribir por WhatsApp, el lead va al asesor del inmueble (regla de
// Salomón del 22 dic 2026: cada lead a su asesor) y Angélica recibe el aviso de a quién se le pasó,
// con un botón que abre el recorrido del lead en Seguimiento. Sin asesor en el inmueble, va a Angélica.
// Una vez por contacto. dep: { repo, enviarWhatsapp, angelicaId }
const PLANTILLA_ANGELICA = "lead_lomi_angelica";
function crearAvisoSinWhatsapp(dep){
  const repo = dep.repo;
  const angelicaId = dep.angelicaId || ANGELICA_ID;
  return async function avisar(c, motivo){
    if(!c || await repo.avisoYaEnviado(c.id, "sin_whatsapp")) return false;
    const ficha = c.propiedad_id ? await repo.inmueble(c.propiedad_id) : null;
    const aviso = limpio(String(c.notas || "").replace(/^Aviso de [^:]*:\s*/, "").replace(/\s*·.*$/, ""), 120);
    const titulo = ficha ? limpio(ficha.titulo || "inmueble " + ficha.id, 120) : (aviso || "sin inmueble identificado");
    const origen = PORTALES[String(c.canal || "").toLowerCase()] || limpio(c.canal || c.fuente || "la página", 40);
    const resumen = ["Llegó por " + origen,
      c.email ? "Correo: " + limpio(c.email, 120) : "",
      c.mensaje ? "Escribió: " + limpio(c.mensaje, 200) : ""].filter(Boolean).join(". ");
    const telefono = limpio(c.telefono, 30) || "sin celular";
    const cliente = limpio(c.nombre, 80) || "Cliente sin nombre";

    let asesorId = (ficha && ficha.asesor_id) || angelicaId;
    let asesor = await repo.asesor(asesorId);
    if(!asesor){ asesorId = angelicaId; asesor = await repo.asesor(angelicaId); }
    const esAngelica = asesorId === angelicaId;
    const nombreAsesor = esAngelica ? "Angélica" : (limpio(asesor && asesor.nombre_completo, 80).split(" ")[0] || "el asesor");
    if(!esAngelica && repo.actualizarContacto){
      try{ await repo.actualizarContacto(c.id, { asesor_id: asesorId }); }catch(e){ console.error("primeros-auto asesor:", String(e && e.message || "").slice(0, 80)); }
    }

    const canales = [];
    const envios = [];
    const numero = avisoAsesor.celular(asesor && asesor.telefono);
    if(numero){
      try{
        const ids = await dep.enviarWhatsapp(numero, [{ tipo: "plantilla", nombre: PLANTILLA_AVISO, idioma: "es", parametros: [cliente, titulo, motivo, resumen, telefono], boton: String(c.id) }]);
        canales.push("WhatsApp a " + nombreAsesor);
        envios.push(envio(esAngelica ? "angelica" : "asesor", nombreAsesor, ids));
      }catch(e){ console.error("primeros-auto aviso:", String(e && e.message || "").slice(0, 120)); }
    }
    if(!esAngelica){
      const angelica = await repo.asesor(angelicaId);
      const numAng = avisoAsesor.celular(angelica && angelica.telefono);
      if(numAng){
        try{
          const ids = await dep.enviarWhatsapp(numAng, [{ tipo: "plantilla", nombre: PLANTILLA_ANGELICA, idioma: "es", parametros: [cliente, titulo, motivo, nombreAsesor], boton: "r-" + c.id }]);
          canales.push("WhatsApp a Angélica");
          envios.push(envio("angelica", "Angélica", ids));
        }catch(e){ console.error("primeros-auto aviso angélica:", String(e && e.message || "").slice(0, 120)); }
      }
    }
    await repo.anotarContacto(c.id,
      "Lomi no pudo escribirle por WhatsApp (" + motivo + "). Se le pasó a " + nombreAsesor + (canales.length ? ". Avisos: " + canales.join(", ") + "." : ", pero ningún aviso salió; hay que contactarlo desde Contactos."),
      { aviso: "sin_whatsapp", motivo: motivo, avisado: canales.length > 0, asesor_id: asesorId, envios: envios.filter(Boolean) });
    return canales.length > 0;
  };
}

// dep: { repo, enviarWhatsapp, aprobada(nombre), ahora(), enviarPrimero?, avisoSinWhatsapp? }
function crearPrimerosAuto(dep){
  const repo = dep.repo;
  const ahora = dep.ahora || function(){ return new Date(); };
  const enviarPrimero = dep.enviarPrimero || crearPrimerMensaje({ repo: repo, enviarWhatsapp: dep.enviarWhatsapp, ahora: ahora, plantillaAprobada: dep.aprobada });
  const avisoSin = dep.avisoSinWhatsapp || crearAvisoSinWhatsapp({ repo: repo, enviarWhatsapp: dep.enviarWhatsapp });
  const segundo = dep.segundoMensaje || crearSegundoMensaje({ repo: repo, enviarWhatsapp: dep.enviarWhatsapp, ahora: ahora });
  const volvio = dep.avisoVolvio || (repo.volvieronEntre ? crearAvisoVolvio({ repo: repo, enviarWhatsapp: dep.enviarWhatsapp, ahora: ahora }) : null);
  const sinAutorizar = dep.avisoSinAutorizar || (repo.conversacionesSinAutorizar ? crearAvisoSinAutorizar({ repo: repo, enviarWhatsapp: dep.enviarWhatsapp, ahora: ahora }) : null);

  async function correr(){
    const t = ahora();
    const h = horaBogota(t);
    if(h < 7 || h >= 21) return { estado: "fuera_de_horario" };
    const cfg = await repo.config();
    if(!cfg || !cfg.activo_whatsapp) return { estado: "whatsapp_apagado" };
    const faltan = [];
    for(const n of NECESARIAS){ if(!(await dep.aprobada(n))) faltan.push(n); }
    if(faltan.length) return { estado: "esperando_meta", faltan: faltan };

    const v = ventana(t);
    const leads = await repo.leadsParaPrimerMensaje(v.desde.toISOString(), v.hasta.toISOString(), 15);
    const r = { estado: "listo", revisados: leads.length, enviados: 0, sin_whatsapp: 0, fallidos: 0 };
    for(const c of leads){
      if(await repo.avisoYaEnviado(c.id, "primer_mensaje") || await repo.avisoYaEnviado(c.id, "sin_whatsapp") || await repo.avisoYaEnviado(c.id, "primer_mensaje_fallido")) continue;
      if(!celular(c.telefono)){
        await avisoSin(c, "no dejó un celular colombiano válido");
        r.sin_whatsapp++;
        continue;
      }
      if(!(await repo.tomarLeadNuevo(c.id))) continue; // otro proceso o una persona ya lo tomó
      let res;
      try{ res = await enviarPrimero({ contactoId: c.id, sistema: true }); }
      catch(e){ res = { ok: false, codigo: "error" }; console.error("primeros-auto:", String(e && e.message || "").slice(0, 120)); }
      if(res.ok){
        try{ await repo.seguimientoInicial(c.id, true); }catch(e){ console.error("primeros-auto seguimiento:", String(e && e.message || "").slice(0, 80)); }
        r.enviados++;
        continue;
      }
      try{ await repo.soltarLead(c.id); }catch(e){ console.error("primeros-auto soltar:", String(e && e.message || "").slice(0, 80)); }
      if(res.codigo === "sin_aprobar"){ r.estado = "esperando_meta"; break; }
      if(res.codigo === "repetido") continue;
      // Otro error: no se reintenta cada 5 minutos; queda para Angélica en Contactos.
      await repo.anotarContacto(c.id, "Lomi no pudo enviarle el primer mensaje por WhatsApp. Queda en Contactos para que Angélica lo contacte.", { aviso: "primer_mensaje_fallido", codigo: res.codigo || "error" });
      r.fallidos++;
    }
    // Segundo intento a las 2 horas (cuando Meta apruebe su plantilla) y marca «Sin respuesta».
    try{
      const s2 = await segundo({ puedeEnviar: await dep.aprobada(PLANTILLA_SEGUNDO) });
      r.segundos = s2.segundos; r.sin_respuesta = s2.sin_respuesta;
    }catch(e){ console.error("primeros-auto segundo:", String(e && e.message || "").slice(0, 120)); }
    // Lead que ya estaba en Contactos y vuelve a escribir por un portal: aviso a Angélica (Lomi no le escribe).
    if(volvio){
      try{ const v2 = await volvio({ puedeEnviar: true }); r.volvieron = v2.volvieron; r.avisos_volvio = v2.avisados; }
      catch(e){ console.error("primeros-auto volvio:", String(e && e.message || "").slice(0, 120)); }
    }
    // Cliente que le contestó a Lomi pero no tocó «Autorizo»: aviso al asesor y a Angélica (26 dic 2026).
    if(sinAutorizar){
      try{ const s3 = await sinAutorizar({ puedeEnviar: true }); r.sin_autorizar = s3.sin_autorizar; r.avisos_sin_autorizar = s3.avisados; }
      catch(e){ console.error("primeros-auto sin autorizar:", String(e && e.message || "").slice(0, 120)); }
    }
    return r;
  }

  // Meta avisa que un mensaje no se entregó: si era el primer mensaje de un lead, vuelve a Angélica.
  async function atenderFallidos(fallidos){
    let n = 0;
    for(const f of (fallidos || [])){
      const id = await repo.contactoPorAvisoEnviado(f.idMensaje, "primer_mensaje");
      if(!id) continue;
      const c = await repo.contactoPorId(id);
      if(!c) continue;
      await repo.soltarLead(id);
      try{ await repo.seguimientoInicial(id, false); }catch(e){}
      await avisoSin(c, f.codigo === 131026 ? "su número no tiene WhatsApp" : "WhatsApp no le entregó el mensaje de Lomi");
      n++;
    }
    return n;
  }

  return { correr: correr, atenderFallidos: atenderFallidos };
}

module.exports = { crearPrimerosAuto, crearAvisoSinWhatsapp, crearRevisorPlantillas, ventana, horaBogota, NECESARIAS };
