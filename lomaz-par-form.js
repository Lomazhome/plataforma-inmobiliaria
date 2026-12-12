/* LoMaz Home · «Venta y arriendo» dentro de agregar-propiedad.html (crear y editar).
   Las reglas y el envío a los portales viven en lomaz-par.js; aquí solo está la pantalla.
   Usa lo que ya define la página: sb, currentUser, showAlert, addLog, setPortalStatus, goStep. */
(function () {
  "use strict";
  var P = window.LomazPar;
  var EDIT_ID = new URLSearchParams(location.search).get("id");
  var modo = EDIT_ID ? "cargando" : "nuevo"; // nuevo | cargando | solo | par | error
  var grupo = null, par = null, estadoInicial = "", previo = "", tituloTocado = false, adminTocada = false, ocupado = false;
  var avisos = [], resultados = {};
  var motorUnico = null;

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value || "").trim() : ""; }
  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }
  function pesos(n) { return "$" + (P.formatoPrecio(n) || "0"); }
  function motor() {
    if (!motorUnico) motorUnico = P.crearMotor({ sb: sb, llamar: P.crearLlamar(sb), usuario: { id: currentUser.id, email: currentUser.email } });
    return motorUnico;
  }
  function esPar() { return val("tipo_operacion") === P.PAR; }
  function clave(t) { return t.id + "|" + t.portal; }

  // ---------- Campos ----------
  function ponerPrecio(id, n) { $(id).value = P.formatoPrecio(n); copiarPrecio(); }
  // Los campos «Precio» y «Administración» de siempre quedan ocultos con los valores de venta, para lo demás de la página que los lee.
  function copiarPrecio() {
    if (!esPar()) return;
    $("precio").value = P.leerPrecio(val("precio_venta")) || "";
    $("precio_admin").value = P.leerPrecio(val("admin_venta")) || "";
    sugerirAdmin();
  }
  function sugerirAdmin() {
    var incluida = val("admin_incluida") === "si";
    $("admin_arriendo").disabled = incluida;
    if (incluida) $("admin_arriendo").value = "";
    else if (!adminTocada) $("admin_arriendo").value = val("admin_venta");
  }
  // Los tipos que no manejan administración (lote, casa…) tampoco la piden en estos bloques.
  function usaAdmin() { return $("grupoAdmin").style.display !== "none"; }
  function ajustarAdmin() { document.querySelectorAll("[data-admin]").forEach(function (e) { e.style.display = usaAdmin() ? "" : "none"; }); }

  // Título, crédito y descripción son los mismos campos de siempre: en este modo se mudan al bloque de venta y al salir vuelven a su lugar.
  var mudanza = [];
  function mudarCampos(si) {
    if (si && !mudanza.length) {
      ["acepta_credito", "titulo", "descripcion"].forEach(function (id) {
        var g = $(id).closest(".form-group"), marca = document.createComment(id);
        g.parentNode.insertBefore(marca, g);
        $("bloqueVenta").appendChild(g);
        mudanza.push([marca, g]);
      });
    } else if (!si) {
      mudanza.forEach(function (x) { x[0].parentNode.replaceChild(x[1], x[0]); });
      mudanza = [];
    }
  }
  function alEscribirPrecio(ev) {
    var e = ev.target, antes = e.value.slice(0, e.selectionStart).replace(/\D/g, "").length;
    var n = ev.inputType === "insertFromPaste" ? P.leerPrecio(e.value) : parseInt(e.value.replace(/\D/g, "") || "0", 10);
    e.value = P.formatoPrecio(n);
    var i = 0; // deja el cursor después del mismo número de cifras
    while (antes > 0 && i < e.value.length) { if (/\d/.test(e.value.charAt(i))) antes--; i++; }
    if (document.activeElement === e) e.setSelectionRange(i, i);
    copiarPrecio();
  }
  function sugerirTitulo() { if (!tituloTocado) $("titulo_arriendo").value = P.tituloPara(val("titulo"), "arriendo"); }
  function marcarPortal(id) { var cb = $(id); if (cb && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); } }
  function alCambiarNegocio() {
    var v = val("tipo_operacion"), si = v === P.PAR, era = document.body.classList.contains("modo-par");
    document.body.classList.toggle("modo-par", si);
    mudarCampos(si);
    ajustarAdmin();
    if (modo === "nuevo" && si && !era) {
      var destino = /^arriendo/.test(previo) ? "canon_arriendo" : "precio_venta", n = P.leerPrecio($("precio").value);
      var adm = P.leerPrecio($("precio_admin").value);
      if (adm && !val("admin_venta")) $("admin_venta").value = P.formatoPrecio(adm);
      if (n && !val(destino)) ponerPrecio(destino, n);
      copiarPrecio();
      sugerirTitulo();
      marcarPortal("ch-fincaraiz");
      marcarPortal("ch-metrocuadrado");
    } else if (modo === "nuevo" && !si && era) {
      $("precio").value = P.leerPrecio(val(/^arriendo/.test(v) ? "canon_arriendo" : "precio_venta")) || "";
    }
    previo = v;
  }

  // ---------- Revisión antes de guardar ----------
  function revisarPaso1() {
    if (!esPar()) return "";
    var m = P.validarPrecios(P.leerPrecio(val("precio_venta")), P.leerPrecio(val("canon_arriendo")));
    if (m) return m;
    if (usaAdmin() && P.leerPrecio(val("admin_venta")) && val("admin_incluida") === "no" && !P.leerPrecio(val("admin_arriendo"))) return "Escribe la administración del arriendo, o indica que está incluida en el canon.";
    if (!val("titulo")) return "Escribe el título del aviso de venta.";
    if (!val("titulo_arriendo")) return "Escribe el título del aviso de arriendo.";
    if (/\b(arriend[oa]|arriendan|alquil\w*)\b/i.test(val("titulo")) && !/\b(ventas?|vend[eo]n?)\b/i.test(val("titulo"))) return "El título del aviso de venta habla de arriendo. Corrígelo para que cada aviso ofrezca lo suyo.";
    if (/\b(ventas?|vend[eo]n?)\b/i.test(val("titulo_arriendo")) && !/\b(arriend[oa]|arriendan)\b/i.test(val("titulo_arriendo"))) return "El título del aviso de arriendo habla de venta. Corrígelo para que cada aviso ofrezca lo suyo.";
    return "";
  }
  function revisarPortales(data, portales) {
    var fotos = (data.fotos || []).length;
    if (portales.indexOf("metrocuadrado") !== -1) {
      if (fotos < 3) return "Metrocuadrado pide mínimo 3 fotos. Súbelas en el paso 2, o desmarca Metrocuadrado.";
      if (!data.latitud || !data.longitud) return "Metrocuadrado necesita el punto en el mapa. Márcalo en el paso 2, o desmarca Metrocuadrado.";
    }
    if (portales.indexOf("fincaraiz") !== -1 && fotos < 1) return "Finca Raíz pide mínimo una foto. Súbela en el paso 2, o desmarca Finca Raíz.";
    return "";
  }
  function armar(data) {
    return P.datosPar(data, {
      precioVenta: P.leerPrecio(val("precio_venta")), canon: P.leerPrecio(val("canon_arriendo")),
      tituloVenta: val("titulo"), tituloArriendo: val("titulo_arriendo"), descripcionArriendo: val("descripcion_arriendo"),
      adminArriendo: P.leerPrecio(val("admin_arriendo")), adminIncluida: val("admin_incluida") === "si"
    });
  }
  function filasResumen() {
    return [["Precio de venta", pesos(P.leerPrecio(val("precio_venta"))) + " COP"], ["Canon de arriendo", pesos(P.leerPrecio(val("canon_arriendo"))) + " COP al mes"], ["Administración en arriendo", val("admin_incluida") === "si" ? "Incluida en el canon" : pesos(P.leerPrecio(val("admin_arriendo")))], ["Título de arriendo", esc(val("titulo_arriendo"))]];
  }
  function notaCupos(tareas) {
    var c = {};
    tareas.forEach(function (t) { if (t.accion === "publicar" && t.portal !== "proppit") c[t.portal] = (c[t.portal] || 0) + 1; });
    var k = Object.keys(c);
    return k.length ? "Cada portal recibe un aviso de venta y otro de arriendo, porque no aceptan los dos precios en el mismo. Avisos nuevos que se usan de tu plan: " + k.map(function (p) { return c[p] + " en " + P.PORTALES[p]; }).join(" y ") + "." : "";
  }

  // ---------- Envío y resultado por portal y por negocio ----------
  function frenarSalida(ev) { ev.preventDefault(); ev.returnValue = ""; }
  async function correr(tareas) {
    ocupado = true;
    window.addEventListener("beforeunload", frenarSalida);
    tareas.forEach(function (t) { resultados[clave(t)] = { espera: true }; });
    pintar();
    var res = [];
    try {
      res = await motor().ejecutar(tareas, function (t, r) { resultados[clave(t)] = r; pintar(); });
      avisos = await motor().avisosDe((par = (await motor().leerPar(par.venta.grupo_negocio)) || par));
      res.forEach(function (r) { if (r.ok) delete resultados[clave(r)]; }); // lo que falló conserva su explicación en pantalla
    } finally {
      ocupado = false;
      window.removeEventListener("beforeunload", frenarSalida);
      pintar();
    }
    return res;
  }
  function contar(res) {
    var bien = res.filter(function (r) { return r.ok; }).length, espera = res.filter(function (r) { return !r.ok && r.estado === "en_proceso"; }).length, mal = res.length - bien - espera;
    if (!mal && !espera) return { tipo: "success", texto: res.length === 1 ? "Listo: el aviso quedó al día." : "Listo: los " + res.length + " avisos quedaron al día." };
    var partes = [bien + " de " + res.length + " avisos quedaron al día"];
    if (espera) partes.push(espera + " en proceso en el portal");
    if (mal) partes.push(mal + " por revisar");
    return { tipo: mal ? "error" : "info", texto: partes.join(", ") + ". Abajo ves cada uno y puedes reintentar solo el que falta." };
  }

  var CHIPS = {
    nada: ["Sin publicar", "148,163,184"], espera: ["En fila", "148,163,184"], trabajando: ["Enviando…", "96,165,250"], en_proceso: ["En proceso", "96,165,250"],
    activo: ["Publicado", "61,155,115"], pausado: ["Pausado", "212,168,75"], retirado: ["Retirado", "148,163,184"], enviando: ["Sin confirmar", "212,168,75"], error: ["Error", "224,122,122"]
  };
  function situacion(a) {
    var r = resultados[clave(a)];
    if (r && (r.espera || r.trabajando)) return { tipo: r.espera ? "espera" : "trabajando", texto: "" };
    var e = r ? r.estado : a.estado, texto = r ? r.mensaje : a.mensaje;
    var tipo = !e ? "nada" : P.activo(e) ? "activo" : P.pausado(e) ? "pausado" : P.retirado(e) ? "retirado" : e === "enviando" || e === "en_proceso" ? e : "error";
    if (tipo === "enviando" && !r) texto = "No quedó confirmado si este aviso se creó. Pulsa Revisar.";
    return { tipo: tipo, falla: !!(r && !r.ok), texto: String(texto || "").replace(/^[^|]*\|\s*/, "").replace("[fotos_pendientes] ", "") };
  }
  function botones(a, s) {
    var b = [];
    if (s.tipo === "nada" || s.tipo === "retirado") b.push(["publicar", "Publicar"]);
    if (s.tipo === "error") b.push(["publicar", "Reintentar"]);
    if (s.tipo === "en_proceso" || s.tipo === "enviando") b.push(["publicar", "Revisar"]);
    if (s.tipo === "enviando" && s.falla) b.push(["forzar", "No existe: enviar de nuevo"]);
    if (s.tipo === "activo") b.push(["pausar", "Pausar"]);
    if (s.tipo === "pausado") b.push(["reactivar", "Reactivar"]);
    if (s.tipo === "activo" || s.tipo === "pausado" || (s.tipo === "error" && a.listing_id)) b.push(["retirar", "Retirar"]);
    return b.map(function (x) { return '<button type="button" class="par-btn" data-par="' + x[0] + '" data-id="' + esc(a.id) + '" data-portal="' + a.portal + '"' + (ocupado ? " disabled" : "") + ">" + x[1] + "</button>"; }).join("");
  }
  function pintar() {
    if (!par) return;
    var host = $("parPanel");
    if (!host) {
      host = document.createElement("div");
      host.className = "card";
      host.id = "parPanel";
      host.addEventListener("click", alPulsar);
      $("panel4").insertBefore(host, $("panel4").firstChild);
    }
    var fallidos = 0, html = '<h3>Avisos de <em>venta y arriendo</em></h3><p class="par-nota">Cada portal tiene un aviso de venta y uno de arriendo. Si uno falla, los demás siguen.</p>';
    Object.keys(P.PORTALES).forEach(function (p) {
      html += '<div class="par-portal"><strong>' + P.PORTALES[p] + "</strong>";
      avisos.filter(function (a) { return a.portal === p; }).forEach(function (a) {
        var s = situacion(a), c = CHIPS[s.tipo];
        if (s.tipo === "error") fallidos++;
        html += '<div class="par-fila"><span class="par-negocio">' + P.NEGOCIOS[a.negocio] + "</span><span class=\"par-precio\">" + pesos(par[a.negocio].precio) + (a.negocio === "arriendo" ? " al mes" : "") + '</span><span class="par-chip" style="color:rgb(' + c[1] + ");background:rgba(" + c[1] + ',.16)">' + c[0] + '</span><span class="par-acc">' + botones(a, s) + "</span>" + (s.texto && (s.falla || s.tipo !== "activo") ? '<span class="par-msg' + (s.falla || s.tipo === "error" ? " mal" : "") + '">' + esc(s.texto) + "</span>" : "") + "</div>";
      });
      html += "</div>";
    });
    html += '<div class="par-pie">' + (fallidos > 1 ? '<button type="button" class="par-btn" data-par="todos"' + (ocupado ? " disabled" : "") + ">Reintentar los " + fallidos + " con error</button>" : "") + (modo === "nuevo" && !ocupado ? '<a class="par-btn" href="mis-propiedades.html">Ir a Mis propiedades</a>' : "") + "</div>";
    host.innerHTML = html;
  }
  async function alPulsar(ev) {
    var b = ev.target.closest ? ev.target.closest("button[data-par]") : null;
    if (!b || ocupado) return;
    var accion = b.getAttribute("data-par"), elegidos;
    if (accion === "todos") elegidos = avisos.filter(function (a) { return situacion(a).tipo === "error"; });
    else elegidos = avisos.filter(function (a) { return String(a.id) === b.getAttribute("data-id") && a.portal === b.getAttribute("data-portal"); });
    var a = elegidos[0];
    if (!a) return;
    var cual = "el aviso de " + a.negocio + " en " + P.PORTALES[a.portal];
    if (accion === "publicar" || accion === "todos" || accion === "forzar" || accion === "reactivar") {
      var cerrado = elegidos.filter(function (x) { return par[x.negocio].estado !== "activa"; })[0];
      if (cerrado) { showAlert("La parte de " + cerrado.negocio + " está «" + par[cerrado.negocio].estado + "» en LoMaz Home. Actívala primero y guarda los cambios.", "error"); return; }
    }
    if (accion === "forzar" && !confirm("Abre " + P.PORTALES[a.portal] + " y comprueba que " + cual + " no exista. Si ya existe, enviarlo de nuevo lo duplica y usa otro aviso de tu plan.\n\n¿Confirmas que no existe?")) return;
    if (accion === "retirar" && !confirm("Se va a retirar " + cual + ". No se puede deshacer: para volver a publicarlo se usa un aviso nuevo.\n\n¿Lo retiramos?")) return;
    var tareas = elegidos.map(function (x) {
      return { id: x.id, negocio: x.negocio, portal: x.portal, accion: accion === "forzar" || accion === "todos" ? "publicar" : accion, opciones: { forzar: accion === "forzar" } };
    });
    try { var c = contar(await correr(tareas)); showAlert(c.texto, c.tipo); }
    catch (e) { showAlert("No se pudo completar: " + e.message, "error"); }
  }

  // ---------- Crear ----------
  async function publicar(data) {
    var btn = $("btnPublish");
    function parar(m, paso) { if (paso) goStep(paso); showAlert(m, "error"); btn.disabled = false; btn.textContent = "Publicar Propiedad"; }
    var m = revisarPaso1();
    if (m) return parar(m, 1);
    var portales = Object.keys(P.PORTALES).filter(function (p) { return $("ch-" + p) && $("ch-" + p).checked; });
    m = revisarPortales(data, portales);
    if (m) return parar(m);
    var datos = armar(data), est = P.estadosPar(data.estado);
    datos.venta.estado = est.venta;
    datos.arriendo.estado = est.arriendo;
    // Un solo código por formulario: un doble clic o un reintento encuentra lo ya guardado en vez de repetirlo.
    grupo = grupo || crypto.randomUUID();
    addLog("loading", "LoMaz Home", "Guardando la venta y el arriendo...");
    setPortalStatus("lomazhome", "publishing", "Publicando...");
    try { par = await motor().crearPar(datos, grupo); }
    catch (e) {
      addLog("error", "LoMaz Home", esc("Error: " + e.message));
      setPortalStatus("lomazhome", "error", "Error");
      return parar("Error al guardar: " + e.message);
    }
    btn.style.display = "none"; // ya quedó creado: desde aquí se sigue con los botones de cada aviso
    addLog("success", "LoMaz Home", "Quedaron creadas dos propiedades: la de venta (ID " + par.venta.id + ") y la de arriendo (ID " + par.arriendo.id + ").");
    setPortalStatus("lomazhome", "ok", "Guardado");
    avisos = await motor().avisosDe(par);
    var tareas = [];
    portales.forEach(function (p) {
      ["venta", "arriendo"].forEach(function (n) { if (par[n].estado === "activa") tareas.push({ id: par[n].id, negocio: n, portal: p, accion: "publicar" }); });
    });
    pintar();
    var asistidos = [["marketplace", "Facebook Marketplace", "publicarEnFacebookMarketplace"], ["instagram", "Instagram", "publicarEnInstagram"]].filter(function (x) { return $("ch-" + x[0]) && $("ch-" + x[0]).checked; });
    var res = [], envia = false;
    if (tareas.length || asistidos.length) {
      envia = await confirmarPublicacionPortales(tareas.map(function (t) { return { name: P.nombreAviso(t) }; }).concat(asistidos.map(function (x) { return { name: x[1], asistido: true }; })), { intro: "La venta y el arriendo ya quedaron guardados en LoMaz Home. Esto es lo que se enviará ahora:", nota: notaCupos(tareas), si: "Sí, publicar ahora" });
    }
    if (envia && tareas.length) {
      showAlert("Enviando los avisos. Puede tardar un par de minutos; no cierres esta página.", "info");
      res = await correr(tareas);
      portales.forEach(function (p) {
        var suyos = res.filter(function (r) { return r.portal === p; }), bien = suyos.filter(function (r) { return r.ok; }).length;
        setPortalStatus(p, bien === suyos.length ? "ok" : "error", bien + " de " + suyos.length + " avisos");
      });
      res.forEach(function (r) { addLog(r.ok ? "success" : r.estado === "en_proceso" ? "info" : "error", P.nombreAviso(r), esc(r.mensaje)); });
    }
    if (envia) {
      for (var i = 0; i < asistidos.length; i++) {
        var x = asistidos[i], r = await window[x[2]](Object.assign({}, datos.venta, { canon_arriendo: datos.arriendo.precio }), par.venta.id);
        await sb.from("publicaciones_portales").insert({ propiedad_id: par.venta.id, portal: x[0], estado: r.ok ? "preparado_manual" : "error", mensaje: r.msg, asesor_id: currentUser.id });
        setPortalStatus(x[0], r.ok ? "ok" : "error", r.ok ? "Listo p/ pegar" : "Error");
        addLog(r.ok ? "success" : "error", x[1], esc(r.msg));
      }
    }
    if (!envia) {
      var cerrado = portales.length && !tareas.length;
      return showAlert("La venta y el arriendo quedaron guardados en LoMaz Home. " + (cerrado ? "No se enviaron a los portales porque el inmueble no está activo." : "No se envió nada a los portales."), "success");
    }
    var c = contar(res);
    if (!res.length || c.tipo === "success") {
      showAlert("La venta y el arriendo quedaron publicados. Vamos a Mis propiedades...", "success");
      setTimeout(function () { window.location.href = "mis-propiedades.html"; }, 3500);
    } else showAlert(c.texto, c.tipo);
  }

  // ---------- Editar ----------
  async function cargarEdicion(fila) {
    if (!fila.grupo_negocio) { modo = "solo"; return; }
    try { par = await motor().leerPar(fila.grupo_negocio); }
    catch (e) { modo = "error"; showAlert(e.message + " Recarga la página antes de guardar.", "error"); return; }
    if (!par) { modo = "solo"; if (window.lmzRenderPortales) window.lmzRenderPortales(); return; } // el otro registro ya no existe
    modo = "par";
    var sel = $("tipo_operacion"), o = document.createElement("option");
    o.value = P.PAR;
    o.textContent = "Venta y arriendo";
    sel.appendChild(o);
    sel.value = P.PAR;
    sel.disabled = true;
    alCambiarNegocio();
    $("titulo").value = par.venta.titulo || "";
    $("titulo_arriendo").value = par.arriendo.titulo || "";
    tituloTocado = true;
    $("descripcion").value = par.venta.descripcion || "";
    $("descripcion_arriendo").value = par.arriendo.descripcion === par.venta.descripcion ? "" : par.arriendo.descripcion || "";
    $("acepta_credito").value = par.venta.acepta_creditos ? "si" : "no";
    var admV = Number(par.venta.precio_admin) || 0, admA = Number(par.arriendo.precio_admin) || 0;
    $("admin_venta").value = P.formatoPrecio(admV);
    $("admin_arriendo").value = P.formatoPrecio(admA);
    $("admin_incluida").value = admV && !admA ? "si" : "no";
    adminTocada = admV !== admA;
    ponerPrecio("precio_venta", par.venta.precio);
    ponerPrecio("canon_arriendo", par.arriendo.precio);
    estadoInicial = P.estadoConjunto(par.venta.estado, par.arriendo.estado);
    $("status_propiedad").value = estadoInicial;
    if ($("cardPortalesEdit")) $("cardPortalesEdit").remove();
    avisos = await motor().avisosDe(par);
    pintar();
  }
  // El panel de portales de siempre maneja un solo registro: en «Venta y arriendo» lo reemplaza el de arriba.
  function reemplazaPanel() { return !!(window.__EDIT_ROW && window.__EDIT_ROW.grupo_negocio && modo !== "solo"); }

  // Devuelve true si el guardado ya se atendió aquí; false si es un inmueble de un solo negocio.
  async function guardarEdicion(data) {
    if (!reemplazaPanel()) return false;
    if (modo !== "par") { showAlert("La venta y el arriendo de este inmueble no han terminado de cargar. Recarga la página e intenta de nuevo.", "error"); return true; }
    if (ocupado) { showAlert("Todavía se están enviando avisos. Espera a que terminen y vuelve a guardar.", "error"); return true; }
    var m = revisarPaso1();
    if (m) { goStep(1); showAlert(m, "error"); return true; }
    var antes = par, datos = armar(data), est = data.estado === estadoInicial ? { venta: antes.venta.estado, arriendo: antes.arriendo.estado } : P.estadosPar(data.estado);
    datos.venta.estado = est.venta;
    datos.arriendo.estado = est.arriendo;
    var fotosCambiaron = JSON.stringify(antes.venta.fotos || []) !== JSON.stringify(data.fotos || []);
    avisos = await motor().avisosDe(antes);
    try { par = await motor().guardarPar(antes, datos); }
    catch (e) { showAlert(e.message, "error"); return true; }
    window.__EDIT_ROW = String(par.venta.id) === String(EDIT_ID) ? par.venta : par.arriendo;
    estadoInicial = P.estadoConjunto(est.venta, est.arriendo);
    $("status_propiedad").value = estadoInicial;
    resultados = {};
    pintar();

    var porEstado = P.tareasPorEstado(antes, est, avisos), tareas = porEstado.slice(), calladas = [];
    avisos.forEach(function (a) {
      if (porEstado.some(function (t) { return clave(t) === clave(a); })) return;
      var t = { id: a.id, negocio: a.negocio, portal: a.portal, accion: "actualizar", opciones: { fotosCambiaron: fotosCambiaron } };
      var marcado = $("ch-" + a.portal) && $("ch-" + a.portal).checked;
      if (a.portal !== "proppit" && (P.activo(a.estado) || a.estado === "en_proceso")) tareas.push(t);
      else if (a.portal !== "proppit" && P.pausado(a.estado)) { if (fotosCambiaron) calladas.push(t); }
      else if (est[a.negocio] === "activa" && ((marcado && (!a.estado || a.estado === "error")) || (a.estado === "error" && a.listing_id))) tareas.push(Object.assign(t, { accion: "publicar" }));
    });
    if (calladas.length) await correr(calladas);
    if (!tareas.length) { showAlert("Cambios guardados en la venta y en el arriendo.", "success"); return true; }
    var solo = false;
    try { solo = localStorage.getItem("lmzAutoActualizarPortales") === "1" && tareas.every(function (t) { return t.accion === "actualizar"; }); } catch (_e) { /* se pregunta */ }
    var verbos = { publicar: "crear el aviso", actualizar: "actualizar", pausar: "pausar", reactivar: "reactivar" };
    if (!solo && !(await confirmarPublicacionPortales(tareas.map(function (t) { return { name: P.nombreAviso(t) + ": " + verbos[t.accion] }; }), { titulo: "¿Llevamos los cambios a los portales?", intro: "La venta y el arriendo ya quedaron guardados en LoMaz Home. Esto es lo que se enviará ahora:", nota: notaCupos(tareas), si: "Sí, enviar ahora" }))) {
      showAlert("Cambios guardados en LoMaz Home. Los portales siguen como estaban.", "info");
      return true;
    }
    showAlert("Cambios guardados. Actualizando los portales; no cierres esta página.", "info");
    var c = contar(await correr(tareas));
    showAlert("Cambios guardados. " + c.texto, c.tipo);
    return true;
  }

  function arrancar() {
    var sel = $("tipo_operacion");
    if (EDIT_ID) { var o = sel.querySelector('option[value="' + P.PAR + '"]'); if (o) o.remove(); } // un inmueble guardado no cambia de uno a dos registros
    sel.addEventListener("change", alCambiarNegocio);
    $("admin_arriendo").addEventListener("input", function () { adminTocada = true; }); // va antes: lo escrito a mano no se reemplaza
    ["precio_venta", "canon_arriendo", "admin_venta", "admin_arriendo"].forEach(function (id) { $(id).addEventListener("input", alEscribirPrecio); });
    $("admin_incluida").addEventListener("change", function () { adminTocada = false; sugerirAdmin(); });
    $("precio_admin").addEventListener("input", function () { if (esPar()) ponerPrecio("admin_venta", P.leerPrecio($("precio_admin").value)); }); // lo llena «Importar desde Captación»
    $("tipo_propiedad").addEventListener("change", function () { setTimeout(ajustarAdmin, 0); }); // después de que la página oculta o muestra el campo
    $("titulo").addEventListener("input", function () { if (esPar()) sugerirTitulo(); });
    $("titulo_arriendo").addEventListener("input", function () { tituloTocado = !!val("titulo_arriendo"); });
    if (esPar()) alCambiarNegocio(); // el navegador restauró el formulario
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();

  window.LomazParForm = { esPar: esPar, ponerPrecio: ponerPrecio, revisarPaso1: revisarPaso1, filasResumen: filasResumen, publicar: publicar, cargarEdicion: cargarEdicion, reemplazaPanel: reemplazaPanel, guardarEdicion: guardarEdicion };
})();
