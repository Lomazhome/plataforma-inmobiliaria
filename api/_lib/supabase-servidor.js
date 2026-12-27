// Acceso a Supabase desde las funciones del servidor de Lomi.
//
// - Usa la llave de servicio (variable SUPABASE_SERVICE_KEY en Vercel), que salta las
//   reglas RLS. Por eso SOLO se usa aquí, en el servidor; el navegador nunca la ve.
// - Habla directo con la API REST de Supabase con fetch: sin paquetes externos.
// - Expone un «repositorio» con las operaciones que necesita el agente. Las pruebas
//   (tests/mensajeria.test.mjs) usan uno falso en memoria con las mismas funciones.

const SUPABASE_URL = process.env.SUPABASE_URL || "https://lniouebpuuuqctrgxoiw.supabase.co";

// Columnas del inventario que Lomi puede ver. La dirección, las coordenadas, la
// comisión y los datos del propietario NO están aquí a propósito: el modelo nunca los recibe.
const COLUMNAS_INMUEBLE = [
  "id", "titulo", "codigo_interno", "tipo_negocio", "tipo_propiedad", "subtipo", "barrio", "ciudad",
  "precio", "precio_admin", "administracion", "precio_negociable", "area_construida", "area_privada", "area_total",
  "m2_construccion", "habitaciones", "banos", "garajes", "parqueaderos", "estrato", "piso", "antiguedad",
  "edad_inmueble", "deposito", "acepta_mascotas", "amenidades", "caracteristicas", "descripcion",
  "video_url", "tour_virtual_url", "fotos", "foto_principal", "estado", "asesor_id"
].join(",");

function crearCliente(clave, base){
  base = base || SUPABASE_URL;
  async function pedir(metodo, ruta, cuerpo, prefer){
    const cabeceras = { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" };
    if(prefer) cabeceras.Prefer = prefer;
    const r = await fetch(base + "/rest/v1/" + ruta, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    const texto = await r.text();
    if(!r.ok) throw new Error("Supabase " + metodo + " " + ruta.split("?")[0] + " → " + r.status + ": " + texto.slice(0, 300));
    return texto ? JSON.parse(texto) : null;
  }
  return {
    leer: function(ruta){ return pedir("GET", ruta); },
    insertar: function(tabla, filas, extra){ return pedir("POST", tabla + (extra || ""), filas, "return=representation"); },
    insertarSinDuplicar: function(tabla, filas, columna){ return pedir("POST", tabla + "?on_conflict=" + columna, filas, "resolution=ignore-duplicates,return=representation"); },
    actualizar: function(tabla, filtro, cambios){ return pedir("PATCH", tabla + "?" + filtro, cambios, "return=representation"); },
    borrar: function(tabla, filtro){ return pedir("DELETE", tabla + "?" + filtro); }
  };
}

const e = encodeURIComponent;

function crearRepositorio(clave, base){
  const sb = crearCliente(clave, base);
  let cacheInventario = null;

  return {
    async config(){
      const f = await sb.leer("msj_config?id=eq.1&select=*");
      return (f && f[0]) || {};
    },

    async conversacion(canal, idExterno, nombre){
      const filtro = "canal=eq." + e(canal) + "&id_externo=eq." + e(idExterno);
      let f = await sb.leer("msj_conversaciones?" + filtro + "&select=*");
      if(f && f[0]) return f[0];
      await sb.insertarSinDuplicar("msj_conversaciones", [{ canal: canal, id_externo: idExterno, nombre: nombre || null }], "canal,id_externo");
      f = await sb.leer("msj_conversaciones?" + filtro + "&select=*");
      return f[0];
    },

    // La conversación de WhatsApp más reciente de un contacto (para seguir el hilo de Lomi).
    async conversacionDeContacto(contactoId){
      const f = await sb.leer("msj_conversaciones?contacto_id=eq." + e(contactoId) + "&canal=eq.whatsapp&select=*&order=updated_at.desc&limit=1");
      return (f && f[0]) || null;
    },

    async conversacionPorId(id){
      const f = await sb.leer("msj_conversaciones?id=eq." + e(id) + "&select=*");
      return (f && f[0]) || null;
    },

    async actualizarConversacion(id, cambios){
      cambios.updated_at = new Date().toISOString();
      const f = await sb.actualizar("msj_conversaciones", "id=eq." + e(id), cambios);
      return f && f[0];
    },

    async borrarConversacion(id){ await sb.borrar("msj_conversaciones", "id=eq." + e(id)); },

    // Devuelve la fila guardada, o null si ese id de Meta ya estaba (mensaje repetido).
    async guardarMensaje(fila){
      if(!fila.id_externo_mensaje){
        const f = await sb.insertar("msj_mensajes", [fila]);
        return f[0];
      }
      const f = await sb.insertarSinDuplicar("msj_mensajes", [fila], "id_externo_mensaje");
      return (f && f[0]) || null;
    },

    async ultimaEntrada(conversacionId){
      const f = await sb.leer("msj_mensajes?conversacion_id=eq." + e(conversacionId) + "&direccion=eq.entrada&select=id,created_at&order=created_at.desc,id.desc&limit=1");
      return (f && f[0]) || null;
    },

    async entradasPendientes(conversacionId){
      return sb.leer("msj_mensajes?conversacion_id=eq." + e(conversacionId) + "&direccion=eq.entrada&procesado=eq.false&select=*&order=created_at.asc");
    },

    async marcarProcesados(ids){
      if(!ids.length) return;
      await sb.actualizar("msj_mensajes", "id=in.(" + ids.map(e).join(",") + ")", { procesado: true });
    },

    async historial(conversacionId, limite){
      const f = await sb.leer("msj_mensajes?conversacion_id=eq." + e(conversacionId) + "&procesado=eq.true&select=id,direccion,tipo,contenido,created_at&order=created_at.desc&limit=" + (limite || 20));
      return (f || []).reverse();
    },

    async correcciones(){
      return sb.leer("msj_correcciones?activa=eq.true&select=mensaje_cliente,respuesta_correcta,created_at&order=created_at.desc&limit=300");
    },

    async anuncio(canal, adId){
      const f = await sb.leer("msj_anuncios?ad_id=eq." + e(adId) + "&canal=in.(" + e(canal) + ",todos)&select=*&limit=1");
      return (f && f[0]) || null;
    },

    // El inventario activo completo es pequeño: se lee una vez por llamada y se filtra en el código.
    async inventario(){
      if(cacheInventario) return cacheInventario;
      cacheInventario = await sb.leer("propiedades?estado=eq.activa&select=" + COLUMNAS_INMUEBLE + "&order=id.asc&limit=1000");
      return cacheInventario;
    },

    async inmueble(id){
      const f = await sb.leer("propiedades?id=eq." + e(id) + "&select=" + COLUMNAS_INMUEBLE);
      return (f && f[0]) || null;
    },

    // El trigger de contactos evita duplicados por teléfono: si ya existe, no inserta y
    // deja una nota en su historial. Por eso, después se busca por teléfono.
    async guardarContacto(datos){
      const f = await sb.insertar("contactos", [datos]);
      if(f && f[0]) return f[0].id;
      if(!datos.telefono) return null;
      const tel = String(datos.telefono).replace(/\D/g, "").replace(/^57(\d{10})$/, "$1");
      const g = await sb.leer("contactos?telefono=eq." + e(tel) + "&select=id&order=created_at.desc&limit=1");
      if(g && g[0]){
        const cambios = {};
        ["consent_at", "consent_version", "consent_canal"].forEach(function(k){ if(datos[k]) cambios[k] = datos[k]; });
        if(Object.keys(cambios).length) await sb.actualizar("contactos", "id=eq." + e(g[0].id) + "&consent_at=is.null", cambios);
        return g[0].id;
      }
      return null;
    },

    // Contacto del CRM que ya tiene ese teléfono (el mismo formato que deja el trigger: 10 dígitos).
    async contactoPorTelefono(telefono){
      const tel = String(telefono || "").replace(/\D/g, "").replace(/^57(\d{10})$/, "$1");
      if(!tel) return null;
      const f = await sb.leer("contactos?telefono=eq." + e(tel) + "&select=id,nombre,email,tipo,propiedad_id,asesor_id,consent_at&order=created_at.desc&limit=1");
      return (f && f[0]) || null;
    },

    // «soloSi» es un filtro extra de la API (por ejemplo «asesor_id=is.null») para no pisar lo que ya puso el equipo.
    async actualizarContacto(id, cambios, soloSi){
      if(!id || !Object.keys(cambios || {}).length) return;
      await sb.actualizar("contactos", "id=eq." + e(id) + (soloSi ? "&" + soloSi : ""), cambios);
    },

    // Deja una línea en el historial de la ficha del contacto.
    async anotarContacto(id, texto, datos){
      if(!id || !texto) return;
      await sb.insertar("contacto_actividades", [{ contacto_id: id, tipo: "sistema", texto: String(texto).slice(0, 1000), datos: datos || null }]);
    },

    // Chat ARIA de la web: una fila por visita (session_id), que se va completando con cada mensaje.
    async guardarChatWeb(sesion, mensajes, pagina){
      const f = await sb.leer("chat_conversaciones?session_id=eq." + e(sesion) + "&select=id&order=creado_en.asc&limit=1");
      if(f && f[0]){ await sb.actualizar("chat_conversaciones", "id=eq." + e(f[0].id), { messages: mensajes }); return f[0].id; }
      const g = await sb.insertar("chat_conversaciones", [{ session_id: sesion, messages: mensajes, origen: pagina || "web" }]);
      return g && g[0] && g[0].id;
    },

    // Suma un inmueble a la lista de intereses del contacto (si ya estaba, no hace nada ni le cambia el estado).
    async registrarInteres(contactoId, propiedadId, origen){
      const n = Number(propiedadId);
      if(!contactoId || !isFinite(n) || n <= 0) return;
      await sb.insertarSinDuplicar("contacto_intereses", [{ contacto_id: contactoId, propiedad_id: n, origen: origen || "chat_lomi" }], "contacto_id,propiedad_id");
    },

    // Solo borra si el contacto sigue sin autorización de datos: uno autorizado nunca se borra desde aquí.
    async borrarContactoSinAutorizacion(id){
      if(!id) return;
      await sb.borrar("contactos", "id=eq." + e(id) + "&consent_at=is.null");
    },

    // Asesor responsable de un inmueble (para avisarle). Null si no existe o está inactivo.
    async asesor(usuarioId){
      if(!usuarioId) return null;
      const f = await sb.leer("perfiles_usuarios?id=eq." + e(usuarioId) + "&select=id,nombre_completo,telefono,activo");
      const p = f && f[0];
      return p && p.activo !== false ? p : null;
    },

    // Avisos a asesores que ya salieron desde «desde» (fecha ISO). Con contacto e inmueble sirve
    // para no repetir el mismo aviso; sin ellos, para frenar una avalancha de formularios falsos.
    async avisosDesde(desde, contactoId, propiedadId, tope){
      let ruta = "contacto_actividades?datos->>aviso=eq.asesor&created_at=gt." + e(desde) + "&select=id&limit=" + (tope || 1);
      if(contactoId) ruta += "&contacto_id=eq." + e(contactoId) + "&datos->>propiedad_id=eq." + e(propiedadId);
      return ((await sb.leer(ruta)) || []).length;
    },

    async contactoPorId(id){
      const f = await sb.leer("contactos?id=eq." + e(id) + "&select=id,nombre,telefono,email,tipo,etapa,propiedad_id,canal,fuente,mensaje,notas,primer_mensaje,created_at,consent_at,asesor_id");
      return (f && f[0]) || null;
    },

    // Primer mensaje automático (api/_lib/primeros-auto.js): interesados nuevos llegados desde «desde»
    // y con más de unos minutos (la rutina de portales los marca como contestados justo después de
    // cargarlos). No incluye a los que escribieron ellos mismos por WhatsApp: con esos ya habla Lomi.
    async leadsParaPrimerMensaje(desde, hasta, tope){
      const ruta = "contactos?etapa=eq.nuevo&tipo=in.(comprador,inquilino)&fuente=neq.whatsapp" +
        "&created_at=gte." + e(desde) + "&created_at=lte." + e(hasta) +
        "&select=id,nombre,telefono,email,tipo,etapa,propiedad_id,canal,fuente,mensaje,notas&order=created_at.asc&limit=" + (tope || 15);
      return (await sb.leer(ruta)) || [];
    },

    // Pasa el lead de «nuevo» a «contactado» solo si sigue en «nuevo»: si dos procesos lo intentan
    // a la vez, solo uno lo toma (y solo ese le escribe).
    async tomarLeadNuevo(id){
      const f = await sb.actualizar("contactos", "id=eq." + e(id) + "&etapa=eq.nuevo", { etapa: "contactado" });
      return !!(f && f.length);
    },

    async soltarLead(id){
      await sb.actualizar("contactos", "id=eq." + e(id) + "&etapa=eq.contactado", { etapa: "nuevo" });
    },

    // El seguimiento del día 0 (primer contacto) queda hecho, o se reabre si el mensaje no llegó.
    async seguimientoInicial(id, hecho){
      const cambios = hecho ? { hecho: true, hecho_at: new Date().toISOString() } : { hecho: false, hecho_at: null, hecho_por: null };
      await sb.actualizar("contacto_seguimientos", "contacto_id=eq." + e(id) + "&dia=eq.0", cambios);
    },

    // Contacto al que se le mandó un aviso con ese id de Meta (wamid), para saber a quién no le llegó.
    async contactoPorAvisoEnviado(wamid, tipo){
      const f = await sb.leer("contacto_actividades?datos->>wamid=eq." + e(wamid) + "&datos->>aviso=eq." + e(tipo) + "&select=contacto_id&limit=1");
      return (f && f[0] && f[0].contacto_id) || null;
    },

    // Avisos de un tipo (p. ej. «primer_mensaje») anotados entre dos momentos (segundo-mensaje.js).
    async avisosEntre(tipo, desde, hasta, tope){
      return (await sb.leer("contacto_actividades?datos->>aviso=eq." + e(tipo) + "&created_at=gte." + e(desde) + "&created_at=lte." + e(hasta) +
        "&select=contacto_id,created_at&order=created_at.asc&limit=" + (tope || 30))) || [];
    },

    // ¿El cliente le escribió a la línea de Lomi después de ese momento?
    async clienteEscribioDesde(contactoId, desde){
      const convs = (await sb.leer("msj_conversaciones?contacto_id=eq." + e(contactoId) + "&select=id")) || [];
      if(!convs.length) return false;
      const f = await sb.leer("msj_mensajes?conversacion_id=in.(" + convs.map(function(v){ return e(v.id); }).join(",") + ")&direccion=eq.entrada&created_at=gt." + e(desde) + "&select=id&limit=1");
      return !!(f && f.length);
    },

    // ¿Alguien del equipo hizo algo con el lead (escribió, llamó, anotó) después de ese momento?
    async equipoActuoDesde(contactoId, desde){
      const f = await sb.leer("contacto_actividades?contacto_id=eq." + e(contactoId) + "&usuario_id=not.is.null&created_at=gt." + e(desde) + "&select=id&limit=1");
      return !!(f && f.length);
    },

    // Aviso del historial que lleva ese id de Meta en su lista de envíos (datos.envios).
    async avisoPorWamid(wamid){
      const f = await sb.leer("contacto_actividades?datos=cs." + e(JSON.stringify({ envios: [{ wamid: wamid }] })) + "&select=id,texto,datos&limit=1");
      return (f && f[0]) || null;
    },

    // Cambia un aviso del historial solo si nadie lo cambió entre tanto (datos sigue igual).
    async cambiarAviso(id, datosAntes, cambios){
      const f = await sb.actualizar("contacto_actividades", "id=eq." + e(id) + "&datos=eq." + e(JSON.stringify(datosAntes)), cambios);
      return !!(f && f.length);
    },

    // ¿Ya quedó en el historial del contacto un aviso de ese tipo (p. ej. «primer_mensaje»)?
    // Líneas «Volvió a escribir por …» que deja la rutina de portales (aviso a Angélica, volvio-a-escribir.js).
    async volvieronEntre(desde, hasta, tope){
      return (await sb.leer("contacto_actividades?texto=like." + e("Volvió a escribir por*") + "&created_at=gte." + e(desde) + "&created_at=lte." + e(hasta) +
        "&select=id,contacto_id,created_at,texto,datos&order=created_at.asc&limit=" + (tope || 30))) || [];
    },

    // ¿Hay un aviso de ese tipo para el contacto desde ese momento?
    async avisoDesde(contactoId, tipo, desde){
      const f = await sb.leer("contacto_actividades?contacto_id=eq." + e(contactoId) + "&datos->>aviso=eq." + e(tipo) + "&created_at=gte." + e(desde) + "&select=id&limit=1");
      return !!(f && f.length);
    },

    // Conversaciones de Lomi que esperan la autorización de datos (aviso al asesor, aviso-sin-autorizar.js).
    async conversacionesSinAutorizar(desde, tope){
      return (await sb.leer("msj_conversaciones?datos->>autorizacion_pendiente=not.is.null&atendido_por=eq.agente&contacto_id=not.is.null&updated_at=gte." + e(desde) +
        "&select=id,contacto_id,datos,atendido_por,propiedad_actual_id,updated_at&order=updated_at.asc&limit=" + (tope || 30))) || [];
    },

    async mensajesDe(conversacionId){
      return (await sb.leer("msj_mensajes?conversacion_id=eq." + e(conversacionId) + "&select=id,direccion,herramienta_usada,created_at&order=created_at.asc&limit=200")) || [];
    },

    async actividadesDe(contactoId){
      return (await sb.leer("contacto_actividades?contacto_id=eq." + e(contactoId) + "&select=id,tipo,texto,usuario_id,datos,created_at&order=created_at.asc&limit=200")) || [];
    },

    async avisoYaEnviado(contactoId, tipo){
      const f = await sb.leer("contacto_actividades?contacto_id=eq." + e(contactoId) + "&datos->>aviso=eq." + e(tipo) + "&select=id&limit=1");
      return !!(f && f.length);
    },

    async perfilActivo(usuarioId){
      const f = await sb.leer("perfiles_usuarios?id=eq." + e(usuarioId) + "&select=id,nombre_completo,activo");
      const p = f && f[0];
      return !!(p && p.activo !== false);
    }
  };
}

module.exports = { crearRepositorio: crearRepositorio, COLUMNAS_INMUEBLE: COLUMNAS_INMUEBLE, SUPABASE_URL: SUPABASE_URL };
