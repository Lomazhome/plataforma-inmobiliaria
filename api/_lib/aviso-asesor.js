// Aviso al asesor responsable cuando alguien deja sus datos en la ficha de un inmueble.
//
// Sale por dos caminos y basta con que uno funcione:
//   · WhatsApp al celular del asesor (perfiles_usuarios.telefono), con una plantilla aprobada
//     por Meta. Si el asesor no tiene celular en su perfil, va al número de avisos de Lomi
//     (msj_config.numero_aviso).
//   · Correo al asesor, por la función de Supabase «avisar-asesor» (usa Resend). Por
//     privacidad, el correo solo lleva el primer nombre y el enlace a Contactos.
// Lo que pasó queda escrito en el historial del contacto, para que el equipo lo pueda ver.
//
// La plantilla de WhatsApp se llama «nuevo_contacto_web» (se puede cambiar con la variable
// WA_PLANTILLA_CONTACTO en Vercel). Mientras Meta no la apruebe, el aviso sale solo por correo.

const { SUPABASE_URL } = require("./supabase-servidor.js");

const PLANTILLA = "nuevo_contacto_web";
const MINUTOS_SIN_REPETIR = 30; // misma persona y mismo inmueble
const TOPE_POR_HORA = 40;       // más que esto en una hora es un robot: se guarda, pero no se avisa

function celular(t){
  const d = String(t || "").replace(/\D/g, "");
  if(/^3\d{9}$/.test(d)) return "57" + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

function enviarCorreoReal(clave, pedir){
  return async function(contactoId, propiedadId){
    const r = await (pedir || fetch)(SUPABASE_URL + "/functions/v1/avisar-asesor", {
      method: "POST",
      headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" },
      body: JSON.stringify({ contacto_id: contactoId, propiedad_id: propiedadId })
    });
    if(!r.ok) throw new Error("avisar-asesor " + r.status + ": " + (await r.text()).slice(0, 200));
  };
}

// dep: { repo, enviarWhatsapp(destino, salidas), enviarCorreo(contactoId, propiedadId), plantilla, ahora }
function crearAviso(dep){
  const repo = dep.repo, ahora = dep.ahora || function(){ return new Date(); };

  return async function avisar(contactoId, persona, ficha){
    const haceMin = function(m){ return new Date(ahora().getTime() - m * 60000).toISOString(); };
    if(await repo.avisosDesde(haceMin(MINUTOS_SIN_REPETIR), contactoId, ficha.id)) return { repetido: true };
    if(await repo.avisosDesde(haceMin(60), null, null, TOPE_POR_HORA) >= TOPE_POR_HORA){
      console.error("aviso-asesor: tope por hora alcanzado; el contacto " + contactoId + " quedó guardado sin aviso");
      return { tope: true };
    }

    const asesor = await repo.asesor(ficha.asesor_id);
    const titulo = String(ficha.titulo || "inmueble " + ficha.id).replace(/\s+/g, " ").trim();
    const numero = celular(asesor && asesor.telefono) || celular(((await repo.config()) || {}).numero_aviso);

    // Sin enviarWhatsapp (la línea de Lomi no tiene la plantilla «nuevo_contacto_web»), el aviso
    // inmediato sale solo por correo: el WhatsApp al asesor llega cuando Lomi atiende al cliente
    // (regla de Salomón del 22 dic 2026: Lomi filtra, pasa el lead al asesor y avisa a Angélica).
    const nombres = [], trabajos = [];
    if(dep.enviarWhatsapp){
      nombres.push("WhatsApp");
      trabajos.push((async function(){
        if(!numero) throw new Error("sin celular para avisar");
        await dep.enviarWhatsapp(numero, [{ tipo: "plantilla", nombre: dep.plantilla || PLANTILLA, idioma: "es", parametros: [titulo, persona.nombre, persona.telefono], boton: contactoId }]);
      })());
    }
    nombres.push("correo");
    trabajos.push(dep.enviarCorreo(contactoId, ficha.id));
    const intentos = await Promise.allSettled(trabajos);
    const canales = [];
    nombres.forEach(function(nombre, i){
      if(intentos[i].status === "fulfilled") canales.push(nombre);
      else console.error("aviso-asesor (" + nombre + "):", intentos[i].reason && intentos[i].reason.message);
    });

    const quien = (asesor && asesor.nombre_completo) || "el equipo";
    await repo.anotarContacto(contactoId,
      canales.length ? "Aviso enviado a " + quien + " por " + canales.join(" y ") + ": interés en «" + titulo + "»" +
                       (dep.enviarWhatsapp ? "" : ". Lomi le escribe al cliente por WhatsApp y, cuando lo filtre, le pasa el lead por WhatsApp.")
                     : "No se pudo avisar a " + quien + " del interés en «" + titulo + "». Hay que contactarlo desde aquí.",
      // Solo cuenta como avisado si algún canal funcionó: así un nuevo envío lo vuelve a intentar.
      canales.length ? { aviso: "asesor", propiedad_id: String(ficha.id), canales: canales } : { aviso: "fallido", propiedad_id: String(ficha.id) });
    return { canales: canales };
  };
}

module.exports = { crearAviso: crearAviso, enviarCorreoReal: enviarCorreoReal, celular: celular, PLANTILLA: PLANTILLA };
