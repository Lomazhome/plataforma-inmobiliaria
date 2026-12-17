/* ¿Está bien de precio? — análisis de precio desde la ficha de cada inmueble (propiedad.html).
 *
 * Usa lo mismo que el «ACM rápido» (acm.html):
 *   - api/acm-comparables.js busca avisos parecidos en Finca Raíz y Metrocuadrado;
 *   - el inventario activo de LoMaz Home en la misma zona;
 *   - lomaz-acm-motor.js (LomazACM.evaluar) saca el rango por m².
 * Este archivo solo arma el pedido con los datos de la ficha y compara el precio publicado
 * con el rango. No toca la página ni la base de datos: por eso también lo usan las pruebas.
 */
(function(raiz){
  "use strict";

  var TIPOS = { apartamento: "apartamento", apto: "apartamento", casa: "casa", apartaestudio: "apartaestudio", aparta_estudio: "apartaestudio", estudio: "apartaestudio" };
  var TIPO_N = { apartamento: "Apartamento", casa: "Casa", apartaestudio: "Apartaestudio" };
  var CLAVE_ACM = "lomaz_acm_rapido_v1";   // borrador del ACM rápido (acm.html lo abre tal cual)

  function txt(v){ return v === null || v === undefined ? "" : String(v).trim(); }
  function num(v){ var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function sinTildes(t){ return txt(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, ""); }

  function operacion(p){
    var o = (txt(p.tipo_negocio) || txt(p.tipo_operacion) || txt(p.negocio)).toLowerCase();
    return /arrend|arriend|renta|alquil/.test(o) ? "arriendo" : "venta";
  }
  function areaDe(p){ return num(p.area_privada) || num(p.m2_construccion) || num(p.area_construida) || num(p.area_total); }

  /* El inmueble de la ficha, como lo pide el ACM. Si falta algo, dice qué en palabras sencillas. */
  function sujetoDe(p){
    var tipo = TIPOS[sinTildes(p.tipo_propiedad || p.tipo)];
    if(!tipo) return { ok: false, motivo: "Por ahora el análisis de precio sirve para apartamentos, casas y apartaestudios. Para " + (txt(p.tipo_propiedad) || "este tipo de inmueble").toLowerCase() + " usa el ACM completo de la calculadora." };
    var area = areaDe(p), estrato = Math.round(num(p.estrato));
    var direccion = txt(p.direccion) || txt(p.calle_carrera), barrio = txt(p.barrio);
    if(!(area >= 12 && area <= 5000)) return { ok: false, motivo: "A la ficha le falta el área en metros cuadrados. Agrégala al editar el inmueble y vuelve a intentarlo." };
    if(!(estrato >= 1 && estrato <= 6)) return { ok: false, motivo: "A la ficha le falta el estrato. Agrégalo al editar el inmueble y vuelve a intentarlo." };
    if(direccion.length < 5 && barrio.length < 3) return { ok: false, motivo: "A la ficha le falta la dirección o el barrio. Agrégalo al editar el inmueble y vuelve a intentarlo." };
    if(!num(p.precio)) return { ok: false, motivo: "La ficha no tiene precio publicado, así que no hay con qué comparar." };
    return { ok: true, su: { operacion: operacion(p), tipo: tipo, direccion: direccion, barrio: barrio, area: area, estrato: estrato } };
  }

  /* Lo que se le manda a api/acm-comparables.js por cada portal */
  function pedidoPortal(portal, su){
    return { portal: portal, operacion: su.operacion, tipo: su.tipo, direccion: su.direccion, barrio: su.barrio, area: su.area, estrato: su.estrato };
  }

  /* Inventario de LoMaz Home de la misma zona, sin el inmueble que se estudia */
  function inventario(filas, su, idPropio, zona, mismoBarrio){
    var salida = [];
    (filas || []).forEach(function(f){
      if(String(f.id) === String(idPropio)) return;
      var area = areaDe(f);
      if(!(num(f.precio) > 0) || !(area > 0) || !mismoBarrio(f.barrio, zona)) return;
      salida.push({ fuente: "lomaz", incluido: true, titulo: txt(f.titulo) || (TIPO_N[su.tipo] + " en " + (txt(f.barrio) || "inventario LoMaz")), url: "propiedad-publica.html?id=" + encodeURIComponent(f.id),
        precio: num(f.precio), area: area, estrato: f.estrato || null, barrio: txt(f.barrio), habitaciones: f.habitaciones || null, banos: f.banos || null, garajes: f.parqueaderos || f.garajes || null, antiguedad: null });
    });
    return salida;
  }

  function redondo(n, paso){ return Math.round(n / paso) * paso; }
  function cop(n){ return "$" + Math.round(n).toLocaleString("es-CO"); }
  function pct(n){ return Math.round(Math.abs(n) * 100) + " %"; }

  /* Compara el precio publicado con el rango del ACM y lo dice en una frase */
  function veredicto(E, precio, su){
    var venta = su.operacion !== "arriendo", paso = venta ? 100000 : 10000;
    precio = num(precio);
    if(!E || !E.ok) return { estado: "sin_muestra", titulo: "No hay suficientes avisos parecidos", texto: "Salieron " + ((E && E.utiles) || 0) + " avisos útiles y se necesitan " + ((E && E.minimo) || 3) + ". Ábrelo en el ACM rápido para incluir otros estratos o agregar avisos a mano." };
    var vmin = redondo(E.vmin, paso), vcom = redondo(E.vcom, paso), vmax = redondo(E.vmax, paso);
    var dif = vcom ? precio / vcom - 1 : 0;
    var palabra = venta ? "precio" : "canon";
    var r = { vmin: vmin, vcom: vcom, vmax: vmax, precio: precio, dif: dif, m2Propio: precio / su.area, m2Mercado: E.prom, utiles: E.utiles, homogenea: !!E.homogenea, cv: E.cv };
    if(precio > vmax){
      r.estado = "alto"; r.titulo = "El " + palabra + " está por encima del mercado";
      r.texto = "Está " + pct(dif) + " arriba del valor de mercado estimado (" + cop(vcom) + ") y por encima del " + (venta ? "precio de salida" : "canon de salida") + " (" + cop(vmax) + "). Puede demorar en " + (venta ? "venderse" : "arrendarse") + ".";
    }else if(precio < vmin){
      r.estado = "bajo"; r.titulo = "El " + palabra + " está por debajo del mercado";
      r.texto = "Está " + pct(dif) + " abajo del valor de mercado estimado (" + cop(vcom) + ") y por debajo del " + (venta ? "piso de negociación" : "canon mínimo") + " (" + cop(vmin) + "). Se puede mover rápido, pero vale revisar si el propietario deja plata en la mesa.";
    }else{
      r.estado = "linea"; r.titulo = "El " + palabra + " está en línea con el mercado";
      r.texto = "Está dentro del rango de los avisos parecidos (" + cop(vmin) + " a " + cop(vmax) + ")" + (Math.abs(dif) >= 0.01 ? ", " + pct(dif) + (dif > 0 ? " arriba" : " abajo") + " del valor de mercado estimado (" + cop(vcom) + ")." : ", casi igual al valor de mercado estimado (" + cop(vcom) + ").");
    }
    if(!E.homogenea) r.texto += " Ojo: los avisos varían mucho entre sí; revísalos en el ACM rápido antes de dar una cifra al propietario.";
    return r;
  }

  /* Deja el análisis guardado como borrador del ACM rápido, para abrirlo allá con todo */
  function borradorACM(su, comps, fuentes, barrios, zona, fecha){
    return { clave: CLAVE_ACM, valor: { sujeto: su, comps: (comps || []).map(function(c){ var o = {}; for(var k in c) if(k !== "r") o[k] = c[k]; return o; }), fuentes: fuentes || {}, barrios: barrios || [], zona: zona || "", otrosEstratos: false, fecha: fecha || new Date().toISOString() } };
  }

  var api = { sujetoDe: sujetoDe, pedidoPortal: pedidoPortal, inventario: inventario, veredicto: veredicto, borradorACM: borradorACM, operacion: operacion, areaDe: areaDe, cop: cop, TIPO_N: TIPO_N };
  if(typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.LomazPrecioFicha = api;
})(typeof window !== "undefined" ? window : this);
