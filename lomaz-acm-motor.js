/* ============================================================
   LoMaz Home — lomaz-acm-motor.js
   Motor de cálculo del «ACM rápido» (acm.html).

   Qué hace: recibe el inmueble que se estudia (área, estrato, venta o
   arriendo) y una lista de avisos comparables, y devuelve el valor por m²
   de cada uno ya ajustado, cuáles sirven, cuáles se descartan y por qué,
   y el rango de valor (piso, valor comercial y precio de salida).

   Usa el mismo método de comparación de mercado del ACM completo de la
   calculadora (calculadora.html#acm): factor por diferencia de área,
   descarte cuando el área difiere más del 30 %, promedio y desviación
   estándar de la muestra y criterio de coeficiente de variación ≤ 7,5 %
   (Resolución 620 de 2008 del IGAC).

   No toca la página: solo calcula. Por eso también lo usan las pruebas.
   ============================================================ */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.LomazACM = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {

  var FACTOR_AVISO_VENTA = 0.95;   // un aviso de venta se negocia: se toma el 95 % del precio publicado (igual que el ACM completo)
  var FACTOR_AVISO_ARRIENDO = 1;   // en arriendo se toma el canon publicado tal cual
  var CV_MAXIMO = 0.075;           // criterio de muestra homogénea (Res. 620/2008 IGAC)
  var MINIMO_UTILES = 3;

  // Ajuste por diferencia de área entre el comparable y el inmueble estudiado (mismo escalón del ACM completo)
  function factorArea(areaComp, areaEst) {
    var d = (areaComp - areaEst) / areaEst, a = Math.abs(d), aj = 0, desc = false;
    if (a <= 0.05) aj = 0; else if (a <= 0.10) aj = 0.01; else if (a <= 0.20) aj = 0.025; else if (a <= 0.30) aj = 0.045; else desc = true;
    var s = d > 0 ? 1 : (d < 0 ? -1 : 0);
    return { factor: desc ? 1 : 1 + s * aj, d: d, desc: desc };
  }

  function cuartil(ordenados, q) {
    var pos = (ordenados.length - 1) * q, base = Math.floor(pos), resto = pos - base;
    return ordenados[base + 1] !== undefined ? ordenados[base] + resto * (ordenados[base + 1] - ordenados[base]) : ordenados[base];
  }

  function numero(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /* sujeto:   { area, estrato, operacion: 'venta' | 'arriendo' }
     comps:    [{ id, fuente, precio, area, estrato (o null), incluido (false = lo quitó el asesor) }]
     opciones: { otrosEstratos: true para no descartar los avisos de otro estrato }
     Devuelve  { comps: [...cada uno con .r], utiles, total, ok, prom, desv, cv, homogenea, linf, lsup, vmin, vcom, vmax } */
  function evaluar(sujeto, comps, opciones) {
    opciones = opciones || {};
    var area = numero(sujeto && sujeto.area), estrato = numero(sujeto && sujeto.estrato);
    var fCom = (sujeto && sujeto.operacion) === 'arriendo' ? FACTOR_AVISO_ARRIENDO : FACTOR_AVISO_VENTA;
    var lista = (Array.isArray(comps) ? comps : []).map(function (c) {
      var precio = numero(c.precio), areaC = numero(c.area), est = numero(c.estrato);
      var r = { precio: precio, area: areaC, unit: 0, m2: 0, fArea: 1, fCom: fCom, d: 0, estado: 'util', motivo: '' };
      if (!(precio > 0) || !(areaC > 0) || !(area > 0)) { r.estado = 'incompleto'; r.motivo = 'Falta el precio o el área'; }
      else {
        var fa = factorArea(areaC, area);
        r.fArea = fa.factor; r.d = fa.d; r.unit = precio / areaC; r.m2 = r.unit * fa.factor * fCom;
        if (c.incluido === false) { r.estado = 'quitado'; r.motivo = 'Lo quitaste de la muestra'; }
        else if (fa.desc) { r.estado = 'area'; r.motivo = 'El área difiere más del 30 %'; }
        else if (est > 0 && estrato > 0 && est !== estrato && !opciones.otrosEstratos) { r.estado = 'estrato'; r.motivo = 'Es de estrato ' + est; }
      }
      var copia = {}; for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) copia[k] = c[k];
      copia.r = r; return copia;
    });

    // Valores atípicos: con cinco o más avisos se apartan los que quedan fuera de las vallas de Tukey
    // (1,5 veces el rango entre cuartiles) y que además se alejan más del 15 % de la mediana.
    // La segunda condición evita apartar avisos buenos cuando la muestra es muy pareja.
    var candidatos = lista.filter(function (c) { return c.r.estado === 'util'; });
    if (candidatos.length >= 5) {
      var ord = candidatos.map(function (c) { return c.r.m2; }).sort(function (a, b) { return a - b; });
      var q1 = cuartil(ord, 0.25), q3 = cuartil(ord, 0.75), med = cuartil(ord, 0.5), iqr = q3 - q1;
      var bajo = Math.min(q1 - 1.5 * iqr, med * 0.85), alto = Math.max(q3 + 1.5 * iqr, med * 1.15);
      candidatos.forEach(function (c) {
        if (c.r.m2 < bajo || c.r.m2 > alto) { c.r.estado = 'atipico'; c.r.motivo = c.r.m2 > alto ? 'Precio por m² muy por encima del resto' : 'Precio por m² muy por debajo del resto'; }
      });
    }

    var utiles = lista.filter(function (c) { return c.r.estado === 'util'; });
    var n = utiles.length, res = { comps: lista, utiles: n, total: lista.length, ok: n >= MINIMO_UTILES, minimo: MINIMO_UTILES, fCom: fCom, cvMaximo: CV_MAXIMO };
    if (!res.ok) return res;
    var vals = utiles.map(function (c) { return c.r.m2; });
    var prom = vals.reduce(function (a, b) { return a + b; }, 0) / n;
    var desv = Math.sqrt(vals.reduce(function (a, b) { return a + Math.pow(b - prom, 2); }, 0) / (n - 1));
    res.prom = prom; res.desv = desv; res.cv = prom ? desv / prom : 0; res.homogenea = res.cv <= CV_MAXIMO;
    res.linf = prom - desv; res.lsup = prom + desv;
    res.vmin = Math.round(res.linf * area); res.vcom = Math.round(prom * area); res.vmax = Math.round(res.lsup * area);
    return res;
  }

  // Texto sin tildes ni signos, para comparar nombres de barrios («Suba Pinar» = «pinar de suba»)
  function normalizar(t) {
    return String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(de|del|la|las|el|los|barrio|conjunto|residencial|etapa)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // ¿El barrio de un inmueble de LoMaz corresponde a alguno de los barrios de la zona estudiada?
  function mismoBarrio(barrio, zona) {
    var a = normalizar(barrio); if (!a) return false;
    var pa = a.split(' ').sort().join(' ');
    return (Array.isArray(zona) ? zona : [zona]).some(function (z) {
      var b = normalizar(z); if (!b) return false;
      if (a === b || pa === b.split(' ').sort().join(' ')) return true;
      // uno contiene al otro como palabras completas («colina campestre» dentro de «colina campestre ii»)
      return (' ' + a + ' ').indexOf(' ' + b + ' ') >= 0 || (' ' + b + ' ').indexOf(' ' + a + ' ') >= 0;
    });
  }

  return { evaluar: evaluar, factorArea: factorArea, normalizar: normalizar, mismoBarrio: mismoBarrio, FACTOR_AVISO_VENTA: FACTOR_AVISO_VENTA, CV_MAXIMO: CV_MAXIMO, MINIMO_UTILES: MINIMO_UTILES };
});
