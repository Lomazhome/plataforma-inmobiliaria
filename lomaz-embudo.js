// Embudo por fuente (fase 5 de Lomi 2.0): de cada origen, cuántos contactos llegaron a cita,
// a oferta y a cierre, y cuánto suman los cierres. Lo usa la pestaña «Números» de contactos.html.
//
// Un contacto perdido no se cuenta como si nunca hubiera avanzado: se mira el historial de
// etapas (contacto_actividades, que escribe un trigger en cada cambio) para saber hasta dónde
// llegó antes de perderse. Una cita registrada en «citas» también cuenta como cita.
(function(raiz){
  var ORDEN = ["nuevo", "contactado", "cita", "propuesta", "activo", "oferta", "cerrado"];
  var IDX = {}; ORDEN.forEach(function(k, i){ IDX[k] = i; });

  // Nombre de la fuente. Lo que llega por la página web se separa por canal (chat ARIA,
  // Diagnóstico LO MÁS, formulario…), porque son puertas distintas.
  function nombreFuente(c, fuentes, canales){
    var f = c.fuente || "otro";
    if((f === "web" || f === "homepage") && c.canal && canales[c.canal]) return "Web · " + canales[c.canal];
    if(f === "whatsapp" && c.canal === "chat_lomi") return "WhatsApp · Lomi";
    return fuentes[f] || f;
  }

  // Etapa más avanzada a la que llegó cada contacto (índice en ORDEN).
  function maximos(contactos, actividades, citas){
    var max = {};
    function subir(id, k){ if(id && IDX[k] !== undefined && (max[id] === undefined || IDX[k] > max[id])) max[id] = IDX[k]; }
    contactos.forEach(function(c){ subir(c.id, c.etapa === "perdido" ? "nuevo" : c.etapa); });
    (actividades || []).forEach(function(a){ var d = a.datos || {}; subir(a.contacto_id, d.de); subir(a.contacto_id, d.a); });
    (citas || []).forEach(function(z){ subir(z.contacto_id, "cita"); });
    return max;
  }

  function embudoPorFuente(contactos, actividades, citas, nombres){
    nombres = nombres || {};
    var max = maximos(contactos, actividades, citas), filas = {};
    contactos.forEach(function(c){
      var k = nombreFuente(c, nombres.fuentes || {}, nombres.canales || {});
      var f = filas[k] || (filas[k] = { fuente: k, contactos: 0, cita: 0, oferta: 0, cierres: 0, valor: 0, perdidos: 0 });
      var m = max[c.id] || 0;
      f.contactos++;
      if(m >= IDX.cita) f.cita++;
      if(m >= IDX.oferta) f.oferta++;
      if(c.etapa === "cerrado"){ f.cierres++; f.valor += Number(c.precio_final) || 0; }
      if(c.etapa === "perdido") f.perdidos++;
    });
    return Object.keys(filas).map(function(k){ return filas[k]; })
      .sort(function(a, b){ return b.cierres - a.cierres || b.valor - a.valor || b.cita - a.cita || b.contactos - a.contactos; });
  }

  var api = { embudoPorFuente: embudoPorFuente, nombreFuente: nombreFuente, ORDEN: ORDEN };
  if(typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.LomazEmbudo = api;
})(this);
