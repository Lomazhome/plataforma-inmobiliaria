/* Guion de Reel para cada inmueble, desde su ficha (propiedad.html).
 *
 * - Con la clave de Claude: pide el Reel al agente de marketing (api/agente-marketing.js),
 *   el mismo que usa el Planificador, con los datos del inmueble como unica fuente.
 * - Sin la clave (o si el agente no esta publicado): arma un guion de respaldo con plantilla,
 *   usando solo los datos que tiene la ficha. Nunca inventa datos.
 *
 * Funciona en el navegador (window.LomazGuionReel) y en Node (pruebas).
 */
(function(raiz){
  "use strict";

  var WHATSAPP = "300 330 0343";
  var CTA = "Agenda tu visita por WhatsApp al " + WHATSAPP + ".";

  function txt(v){ return v === null || v === undefined ? "" : String(v).trim(); }
  function num(v){ var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

  function operacion(p){
    var o = (txt(p.tipo_negocio) || txt(p.tipo_operacion) || txt(p.negocio)).toLowerCase();
    return /arrend|arriend|renta|alquil/.test(o) ? "arriendo" : "venta";
  }
  function tipoDe(p){ return txt(p.tipo_propiedad) || txt(p.tipo) || "inmueble"; }
  function precioFmt(v, moneda){
    var n = num(v); if(!n) return "";
    return (moneda === "USD" ? "USD " : "$") + n.toLocaleString("es-CO");
  }
  function areaDe(p){ return num(p.m2_construccion) || num(p.area_construida) || num(p.area_privada); }
  function garajesDe(p){ return num(p.garajes) || num(p.parqueaderos); }
  function comercial(p){ return /local|bodega|lote|oficina|consultorio|edificio/i.test(tipoDe(p) + " " + txt(p.titulo)); }
  function plural(n, uno, varios){ return n + " " + (n === 1 ? uno : varios); }
  function enlaceFicha(p){ return "https://www.lomazhome.com/propiedad-publica.html?id=" + encodeURIComponent(p.id); }

  /* Los datos del inmueble en texto, que es lo unico que el agente puede usar */
  function textoPropiedad(p){
    var op = operacion(p), l = [];
    l.push("Tipo de inmueble: " + tipoDe(p) + " en " + op);
    if(txt(p.titulo)) l.push("Título del aviso: " + txt(p.titulo));
    var loc = [p.barrio, p.ciudad, p.departamento].map(txt).filter(Boolean).join(", ");
    if(loc) l.push("Ubicación: " + loc);
    var pr = precioFmt(p.precio, p.moneda);
    if(pr) l.push((op === "arriendo" ? "Canon mensual: " : "Precio: ") + pr);
    var adm = num(p.administracion) || num(p.precio_admin);
    if(adm) l.push("Administración: " + precioFmt(adm, p.moneda));
    if(areaDe(p)) l.push("Área construida: " + areaDe(p) + " m²");
    if(num(p.m2_terreno)) l.push("Área de terreno: " + num(p.m2_terreno) + " m²");
    if(num(p.habitaciones)) l.push("Habitaciones: " + num(p.habitaciones));
    if(num(p.banos)) l.push("Baños: " + num(p.banos));
    if(garajesDe(p)) l.push("Garajes: " + garajesDe(p));
    if(txt(p.estrato)) l.push("Estrato: " + txt(p.estrato));
    if(p.piso !== null && p.piso !== undefined && txt(p.piso)) l.push("Piso: " + txt(p.piso));
    var extras = [];
    if(p.tiene_piscina) extras.push("piscina");
    if(p.acepta_mascotas) extras.push("acepta mascotas");
    var am = Array.isArray(p.amenidades) ? p.amenidades.map(txt).filter(Boolean).join(", ") : txt(p.amenidades);
    if(am) extras.push(am);
    if(extras.length) l.push("Otros: " + extras.join(", "));
    if(txt(p.descripcion)) l.push("Descripción del aviso: " + txt(p.descripcion).slice(0, 2500));
    return l.join("\n");
  }

  /* Lo que se le pide al agente: un Reel del inmueble, con el copy de Instagram y TikTok */
  function pedido(p){
    var titulo = txt(p.titulo) || (tipoDe(p) + " en " + operacion(p));
    return {
      modo: "pieza",
      fuente: { tipo: "propiedad", titulo: titulo, texto: textoPropiedad(p) },
      pieza: { formato: "reel", titulo: "Reel · " + titulo, redes: ["instagram", "tiktok"] },
      marca: { pilar: "Portafolio Inmobiliario" }
    };
  }

  /* Guion de respaldo, sin IA: seis parrafos (un plano cada uno) solo con datos de la ficha */
  function guionRespaldo(p){
    var op = operacion(p), tipo = tipoDe(p), tipoMin = tipo.toLowerCase();
    var barrio = txt(p.barrio) || txt(p.ciudad) || "Bogotá";
    var pr = precioFmt(p.precio, p.moneda), area = areaDe(p), terreno = num(p.m2_terreno);
    var hab = num(p.habitaciones), banos = num(p.banos), gar = garajesDe(p), estrato = txt(p.estrato);

    var gancho = cap(tipoMin) + " en " + op + " en " + barrio + (area ? ", " + area + " m²" : terreno ? ", " + terreno + " m² de terreno" : "") + (pr ? (op === "arriendo" ? ", por " + pr + " al mes" : ", por " + pr) : "") + ".";

    var datos = [];
    var d1 = [];
    if(area) d1.push(area + " metros cuadrados construidos");
    if(terreno) d1.push(terreno + (area ? " de terreno" : " metros cuadrados de terreno"));
    if(hab) d1.push(plural(hab, "habitación", "habitaciones"));
    if(d1.length) datos.push({ texto: "Tiene " + unir(d1) + ".", ve: (area ? "Plano general de la sala y entrada al espacio principal" : "Plano general o desde lo alto de todo el terreno"), pantalla: area ? area + " m²" : terreno ? terreno + " m² de terreno" : plural(hab, "habitación", "habitaciones") });
    var d2 = [];
    if(banos) d2.push(plural(banos, "baño", "baños"));
    if(gar) d2.push(plural(gar, "garaje", "garajes"));
    if(estrato && d2.length) d2.push("estrato " + estrato);
    if(!d2.length && estrato) datos.push({ texto: "Es estrato " + estrato + ".", ve: "Recorrido por el terreno o el frente sobre la vía", pantalla: "Estrato " + estrato });
    else if(d2.length) datos.push({ texto: "Cuenta con " + unir(d2) + ".", ve: "Recorrido por habitaciones y baños; cierre en el garaje si lo hay", pantalla: d2.slice(0, 2).join(" · ") });
    var extras = [];
    if(p.tiene_piscina) extras.push("piscina");
    var am = Array.isArray(p.amenidades) ? p.amenidades.map(txt).filter(Boolean) : [];
    extras = extras.concat(am.slice(0, 3));
    if(extras.length) datos.push({ texto: "Además: " + unir(extras.map(function(x){ return x.toLowerCase(); })) + ".", ve: "Detalle de las zonas comunes o del acabado que más luce", pantalla: cap(extras[0]) });
    if(p.acepta_mascotas) datos.push({ texto: "Y acepta mascotas.", ve: "Plano de la zona donde estaría la mascota (balcón, patio o sala)", pantalla: "Acepta mascotas" });
    datos = datos.slice(0, 3);

    var quien;
    if(comercial(p)) quien = "Si buscas un espacio para tu negocio en " + barrio + ", este es para ti.";
    else if(hab >= 3) quien = "Si buscas espacio para tu familia en " + barrio + ", este es para ti.";
    else quien = "Si quieres vivir en " + barrio + ", este es para ti.";

    var parrafos = [{ texto: gancho, ve: "Fachada o la vista más bonita del inmueble, plano abierto", pantalla: barrio + (pr ? " · " + pr : "") }]
      .concat(datos)
      .concat([{ texto: quien, ve: "Plano lento por el espacio con más luz", pantalla: "" },
               { texto: CTA, ve: (area ? "Plano final en la puerta o la ventana, con el logo de LoMaz Home" : "Plano final desde el frente del inmueble, con el logo de LoMaz Home"), pantalla: "WhatsApp " + WHATSAPP }]);

    var guion = parrafos.map(function(x){ return x.texto; }).join("\n\n");
    var planos = parrafos.map(function(x, i){
      var l = ["PLANO " + (i + 1) + " de " + parrafos.length, "Se ve: " + x.ve, "Se dice: «" + x.texto + "»"];
      if(x.pantalla) l.push("En pantalla: " + x.pantalla);
      return l.join("\n");
    }).join("\n\n");
    var hashtags = ["#LomazHome", "#" + (op === "arriendo" ? "Arriendo" : "Venta") + "Bogotá", "#" + barrio.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/g, "")].join(" ");
    var copy = gancho + "\n\n" + CTA + " El enlace está en el perfil.\n\n" + hashtags;

    return [
      { titulo: "Para grabar y editar", bloques: [
        { id: "gancho", etiqueta: "Gancho · primeros 3 segundos", texto: gancho },
        { id: "guion", etiqueta: "Guion · lo que se dice", texto: guion },
        { id: "planos", etiqueta: "Guion técnico plano a plano · " + parrafos.length + " planos", texto: planos }
      ], notas: ["Dura de 20 a 30 segundos. El gancho se dice en voz alta y se escribe en pantalla en los tres primeros segundos."] },
      { titulo: "Para publicar", bloques: [
        { id: "instagram", etiqueta: "Instagram y TikTok · texto del Reel", texto: copy }
      ] }
    ];
  }

  function cap(s){ s = txt(s); return s.charAt(0).toUpperCase() + s.slice(1); }
  function unir(a){ return a.length <= 1 ? (a[0] || "") : a.slice(0, -1).join(", ") + " y " + a[a.length - 1]; }

  /* Cambia {{ENLACE}} por la ficha publica del inmueble */
  function conEnlace(secciones, p){
    var url = enlaceFicha(p);
    return (secciones || []).map(function(s){
      return { titulo: s.titulo, notas: s.notas, bloques: (s.bloques || []).map(function(b){
        return { id: b.id, etiqueta: b.etiqueta, texto: String(b.texto || "").split("{{ENLACE}}").join(url) };
      }) };
    });
  }

  /* Todo el guion en texto plano, para copiarlo de una vez */
  function textoPlano(secciones, titulo){
    var partes = titulo ? [titulo] : [];
    (secciones || []).forEach(function(s){
      partes.push("== " + s.titulo + " ==");
      (s.bloques || []).forEach(function(b){ partes.push(b.etiqueta + "\n" + b.texto); });
    });
    return partes.join("\n\n");
  }

  var api = { textoPropiedad: textoPropiedad, pedido: pedido, guionRespaldo: guionRespaldo, conEnlace: conEnlace, textoPlano: textoPlano, operacion: operacion, enlaceFicha: enlaceFicha };
  if(typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.LomazGuionReel = api;
})(typeof window !== "undefined" ? window : this);
