/* ============================================================
   LoMaz Home — Editor de Reels: el motor (solo decisiones, sin video)
   - oir():       dónde hay voz y dónde silencio, a partir del sonido.
   - armar():     de las grabaciones a una lista de tomas, con las reglas de edición de LoMaz.
   - planos():    lo que se ve, en orden y numerado.
   - ordenar():   entiende las correcciones escritas más comunes. Lo que no entiende devuelve null.
   - revisar():   la revisión antes de entregar.
   Funciona en el navegador (window.LomazReel) y en Node (pruebas).
   ============================================================ */
(function (raiz) {
  "use strict";
  var MAX = 50, PULSO = 60 / 128;                    // la pista aprobada va a 128 pulsos por minuto
  var ESTILO = {
    gancho: 1, ganchoPos: "arriba", ganchoFijo: false, ganchoDur: 3,
    subs: true, sub: 1, subPos: "abajo",
    letreros: true, letrero: 1,
    toma: 2.5, voz: 1, musica: true, musicaVol: 0.5, cierre: 5
  };

  function copia(o) { return JSON.parse(JSON.stringify(o)); }
  function tope(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function red(v) { return Math.round(v * 1000) / 1000; }
  function limpio(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim(); }
  var sec = 0;
  function nuevoId(p) { return (p || "t") + Date.now().toString(36) + (sec++).toString(36); }

  /* ---------- Oír: voz y silencio ----------
     x: sonido mono (Float32Array) a la frecuencia hz. Devuelve [{a,b}] en segundos. */
  function oir(x, hz) {
    var paso = Math.round(hz * 0.02), n = Math.floor(x.length / paso), e = new Float32Array(n), i, k;
    for (i = 0; i < n; i++) { var s = 0; for (k = i * paso; k < (i + 1) * paso; k++) s += x[k] * x[k]; e[i] = 10 * Math.log10(s / paso + 1e-10); }
    if (!n) return [];
    var o = Array.from(e).sort(function (a, b) { return a - b; });
    var piso = o[Math.floor(n * 0.1)], alto = o[Math.floor(n * 0.95)];
    if (alto < -52) return [];                        // no hay nada que oír
    // Si todo suena parejo (toma ya recortada a la frase) el piso no es silencio: se mide contra la voz.
    var corte = Math.max(Math.min(piso + 10, alto - 12), alto - 30);
    var f = [], ini = -1, calla = 0;
    for (i = 0; i < n; i++) {
      if (e[i] > corte) { if (ini < 0) ini = i; calla = 0; }
      else if (ini >= 0 && ++calla > 17) { f.push([ini, i - calla + 1]); ini = -1; calla = 0; }  // 0,34 s callado
    }
    if (ini >= 0) f.push([ini, n - calla]);
    var fin = x.length / hz;
    return f.filter(function (p) { return p[1] - p[0] >= 9; })                                    // menos de 0,18 s es un golpe
      .map(function (p) { return { a: red(Math.max(0, p[0] * 0.02 - 0.06)), b: red(Math.min(fin, p[1] * 0.02 + 0.12)) }; });
  }

  /* Reparte las palabras de una frase en el tiempo, según lo que cuesta decirlas. */
  function repartir(texto, a, b) {
    var ps = String(texto || "").trim().split(/\s+/).filter(Boolean); if (!ps.length) return [];
    var peso = ps.map(function (p) { return Math.max(2, p.replace(/[^\wáéíóúüñÁÉÍÓÚÜÑ]/g, "").length) + (/[,;]$/.test(p) ? 2 : /[.:?!]$/.test(p) ? 3 : 0); });
    var total = peso.reduce(function (s, v) { return s + v; }, 0), t = a + 0.05, largo = Math.max(0.1, b - a - 0.15);
    return ps.map(function (p, i) { var d = largo * peso[i] / total, w = { t: p, a: red(t), b: red(t + d) }; t += d; return w; });
  }

  /* Si él pega el guion, las palabras quedan como las escribió (nombres y tildes) y el tiempo sale de lo que se oyó. */
  function conGuion(frases, guion) {
    var g = String(guion || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (!g.length) return frases;
    var o = []; frases.forEach(function (f, i) { String(f.texto || "").split(/\s+/).filter(Boolean).forEach(function (p) { o.push({ t: p, f: i }); }); });
    if (!o.length) return frases;
    var A = o.map(function (p) { return limpio(p.t); }), B = g.map(limpio), n = A.length, m = B.length, i, j, D = [];
    function dif(a, b) { if (a === b) return 0; if (!a || !b) return 1; var c = 0, l = Math.min(a.length, b.length); while (c < l && a[c] === b[c]) c++; return c >= 3 ? 0.4 : 1.1; }
    for (i = 0; i <= n; i++) { D[i] = [i]; for (j = 1; j <= m; j++) D[i][j] = i ? Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + dif(A[i - 1], B[j - 1])) : j; }
    if (D[n][m] / Math.max(n, m) > 0.5) return frases;             // el guion no es de esta grabación
    var a = new Array(m).fill(-1); i = n; j = m;
    while (i > 0 && j > 0) { if (Math.abs(D[i][j] - D[i - 1][j - 1] - dif(A[i - 1], B[j - 1])) < 1e-6) { a[j - 1] = o[i - 1].f; i--; j--; } else if (Math.abs(D[i][j] - D[i - 1][j] - 1) < 1e-6) i--; else j--; }
    var ult = 0; for (j = 0; j < m; j++) { if (a[j] < 0) a[j] = ult; ult = a[j]; }
    return frases.map(function (f, k) { var t = g.filter(function (_, q) { return a[q] === k; }).join(" "); return t ? Object.assign({}, f, { texto: t }) : f; });
  }

  /* Si se equivocó y repitió la frase, queda la última vez que la dijo. */
  function repetidas(frases) {
    return frases.map(function (f, i) {
      var a = limpio(f.texto).split(" "), sig = frases[i + 1], b = sig ? limpio(sig.texto).split(" ") : [], k = 0;
      while (k < a.length && k < b.length && a[k] === b[k]) k++;
      return Object.assign({}, f, { fuera: k >= 4 && k >= a.length * 0.6 });
    });
  }

  /* ---------- Coherencia: qué toma muestra lo que se está diciendo ---------- */
  var LUGARES = [
    ["sala", "salas", "estar", "social"], ["comedor", "mesa"], ["cocina", "cocinas", "isla"], ["alcoba", "alcobas", "habitacion", "habitaciones", "cuarto", "cuartos", "dormitorio"],
    ["bano", "banos"], ["terraza", "terrazas", "balcon", "deck"], ["vista", "vistas", "cerros", "montanas", "paisaje", "horizonte"], ["piscina"], ["jacuzzi"],
    ["escalera", "escaleras"], ["luz", "ventanal", "ventanales", "iluminacion", "claraboya", "domo"], ["chimenea"], ["jardin", "jardines", "patio"], ["gimnasio", "gym"],
    ["bbq", "asador"], ["parqueadero", "parqueaderos", "garaje", "garajes"], ["fachada", "casa", "conjunto", "edificio", "dron", "aerea"], ["lote", "terreno", "predio"],
    ["bodega"], ["local", "vitrina"], ["estudio", "oficina"], ["lavanderia", "ropas"], ["techo", "altura"], ["porteria", "entrada", "puerta"]
  ];
  function claves(t) { var p = limpio(t).split(" "), r = []; LUGARES.forEach(function (g, i) { if (p.some(function (x) { return g.indexOf(x) >= 0; })) r.push(i); }); return r; }

  /* ---------- Armar ----------
     p.clips: [{id,nombre,rol:'habla'|'apoyo',dur,letrero,frases:[{a,b,texto}],mejor}]  */
  function armar(p) {
    p = copia(p); p.estilo = Object.assign({}, ESTILO, p.estilo || {});
    var habla = p.clips.filter(function (c) { return c.rol === "habla" && (c.frases || []).length; }), apoyo = p.clips.filter(function (c) { return c.rol !== "habla"; });
    var tomas = [], usados = {};
    if (!habla.length) {
      var pulsos = Math.max(4, Math.round(p.estilo.toma / PULSO)), largo = p.estilo.musica ? pulsos * PULSO : p.estilo.toma, hueco = MAX - p.estilo.cierre;
      p.clips.forEach(function (c) {
        var d = Math.min(largo, c.dur); if (d < 0.8 || hueco < d) return;
        var a = tope(c.mejor == null ? (c.dur - d) / 2 : c.mejor - d / 2, 0, c.dur - d);
        tomas.push({ id: nuevoId(), clip: c.id, a: red(a), b: red(a + d), letrero: c.letrero || "", apoyos: [] }); hueco -= d;
      });
      p.tomas = tomas; return p;
    }
    if (!p.tomas && !p.estilo.ganchoFijo) p.estilo.ganchoPos = "centro";          // arriba le taparía la cara
    habla.forEach(function (c) {
      c.frases.forEach(function (f, i) {
        if (f.fuera) return;
        // Dos frases seguidas de la misma grabación: la segunda se acerca un poco, para que el corte no se sienta como un salto.
        var antes = tomas[tomas.length - 1], cerca = antes && antes.clip === c.id && !(antes.zoom > 1);
        tomas.push({ id: nuevoId(), clip: c.id, a: f.a, b: f.b, texto: f.texto || "", palabras: repartir(f.texto, f.a, f.b), zoom: cerca ? 1.12 : 1, apoyos: [], frase: i });
      });
    });
    tomas.forEach(function (t, k) {
      var dur = t.b - t.a, libre = 1;                                             // él sale cerca de 1 segundo
      t.palabras.forEach(function (w, i) {
        var q = claves(w.t); if (!q.length) return;
        var c = apoyo.find(function (x) { return !usados[x.id] && claves(x.letrero || x.nombre).some(function (z) { return q.indexOf(z) >= 0; }); });
        if (!c) return;
        var desde = Math.max(libre, Math.min(w.a - t.a - 0.15, dur - 1.6)), hasta = Math.min(dur, desde + Math.min(3, c.dur));
        if (dur - hasta < 1.2 && c.dur >= dur - desde) hasta = dur;               // no volver a él por un instante: se alarga la toma de apoyo
        if (hasta - desde < 1.1) return;
        t.apoyos.push(ventana(c, desde, hasta - desde)); usados[c.id] = 1; libre = hasta + 1;
      });
    });
    // Lo que no se nombró va al final, solo con música, mientras quepa.
    var hueco2 = MAX - p.estilo.cierre - tomas.reduce(function (s, t) { return s + t.b - t.a; }, 0);
    apoyo.forEach(function (c) {
      var d = Math.min(p.estilo.toma, c.dur); if (usados[c.id] || d < 0.8 || hueco2 < d) return;
      var v = ventana(c, 0, d); tomas.push({ id: nuevoId(), clip: c.id, a: v.a, b: red(v.a + d), letrero: c.letrero || "", apoyos: [] }); hueco2 -= d;
    });
    p.tomas = tomas; return p;
  }
  function ventana(c, desde, d) { d = Math.min(d, c.dur); return { id: nuevoId("a"), clip: c.id, a: red(tope(c.mejor == null ? (c.dur - d) / 2 : c.mejor - d / 2, 0, c.dur - d)), desde: red(desde), dur: red(d), letrero: c.letrero || "" }; }

  /* ---------- La línea de tiempo ---------- */
  function clipDe(p, id) { return p.clips.find(function (c) { return c.id === id; }) || {}; }
  function duracion(p) { return red((p.tomas || []).reduce(function (s, t) { return s + t.b - t.a; }, 0) + (p.estilo.cierre || 0)); }
  function planos(p) {
    var r = [], t0 = 0;
    (p.tomas || []).forEach(function (t) {
      var d = t.b - t.a, x = 0;
      (t.apoyos || []).slice().sort(function (a, b) { return a.desde - b.desde; }).forEach(function (s) {
        if (s.desde - x > 0.02) r.push({ toma: t.id, clip: t.clip, ini: t0 + x, fin: t0 + s.desde, a: t.a + x, letrero: t.letrero || "", zoom: t.zoom || 1, encuadre: t.encuadre });
        var h = Math.min(d, s.desde + s.dur);
        r.push({ toma: t.id, apoyo: s.id, clip: s.clip, ini: t0 + s.desde, fin: t0 + h, a: s.a, letrero: s.letrero || "", zoom: s.zoom || 1, encuadre: s.encuadre }); x = h;
      });
      if (d - x > 0.02) r.push({ toma: t.id, clip: t.clip, ini: t0 + x, fin: t0 + d, a: t.a + x, letrero: t.letrero || "", zoom: t.zoom || 1, encuadre: t.encuadre });
      t0 += d;
    });
    r.forEach(function (q, i) { q.n = i + 1; q.ini = red(q.ini); q.fin = red(q.fin); q.a = red(q.a); q.nombre = q.letrero || clipDe(p, q.clip).nombre || ""; q.habla = clipDe(p, q.clip).rol === "habla"; });
    return r;
  }
  /* Las voces: qué pedazo de qué grabación suena y cuándo. */
  function voces(p) { var r = [], t0 = 0; (p.tomas || []).forEach(function (t) { if (clipDe(p, t.clip).rol === "habla") r.push({ clip: t.clip, a: t.a, b: t.b, ini: red(t0) }); t0 += t.b - t.a; }); return r; }
  /* Los subtítulos: grupos cortos, que se leen de una mirada. */
  function subtitulos(p) {
    var r = [], t0 = 0;
    (p.tomas || []).forEach(function (t) {
      var g = [];
      function soltar() { if (g.length) r.push({ toma: t.id, w: g.length, t: g.map(function (w) { return w.t; }).join(" "), ini: red(t0 + g[0].a - t.a), fin: red(t0 + g[g.length - 1].b - t.a) }); g = []; }
      (t.palabras || []).forEach(function (w) {
        var largo = g.reduce(function (s, x) { return s + x.t.length + 1; }, 0) + w.t.length;
        if (g.length >= 5 || largo > 26) soltar();
        g.push(w); if (/[.,;:?!]$/.test(w.t) && g.length > 1) soltar();
      });
      // Una sola palabra al final se ve suelta: se lleva una de la línea anterior.
      var ant = r[r.length - 1]; if (g.length === 1 && ant && ant.w > 2 && ant.toma === t.id) { var u = ant.t.lastIndexOf(" "), q = t.palabras[t.palabras.length - 2]; ant.t = ant.t.slice(0, u); ant.fin = red(t0 + q.a - t.a); g.unshift(q); }
      soltar();
      t0 += t.b - t.a;
    });
    for (var i = 0; i < r.length; i++) { var sig = r[i + 1]; r[i].fin = red(sig ? (sig.ini - r[i].fin < 0.5 ? sig.ini : r[i].fin + 0.15) : r[i].fin + 0.15); }
    return r;
  }

  /* ---------- Correcciones escritas ---------- */
  var NUM = { un: 1, uno: 1, una: 1, primera: 1, primer: 1, dos: 2, segunda: 2, tres: 3, tercera: 3, cuatro: 4, cuarta: 4, cinco: 5, quinta: 5, seis: 6, sexta: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
  function numero(s) { s = String(s).replace(",", "."); return NUM[s] || parseFloat(s) || 0; }
  function buscarPlano(p, o) {
    var ps = planos(p), m = o.match(/(?:toma|escena|plano|imagen|parte)s? (?:numero |n )?(\d+|[a-zñ]+)(?! segundo)/), n = m && (NUM[m[1]] || (/^\d+$/.test(m[1]) ? +m[1] : 0));
    if (/ultima (toma|escena|imagen)/.test(o)) n = ps.length;
    if (!n && (m = o.match(/\b(primera|segunda|tercera|cuarta|quinta|sexta) (?:toma|escena|imagen)/))) n = NUM[m[1]];
    if (n) return ps[n - 1] || { falta: n, hay: ps.length };
    var q = o.replace(/\b(quit\w*|elimin\w*|borr\w*|sac\w*|la|el|las|los|de|del|toma|escena|donde|sale|se|ve|mas|larg\w*|cort\w*|alarg\w*|acort\w*|muev\w*|pon\w*|al|principio|inicio|final|cerca|acerc\w*|lejos|alej\w*)\b/g, " ").replace(/\s+/g, " ").trim();
    if (!q) return null;
    var kq = claves(q);
    return ps.find(function (x) { return !x.habla && limpio(x.nombre).indexOf(q) >= 0; }) || ps.find(function (x) { return !x.habla && kq.length && claves(x.nombre).some(function (k) { return kq.indexOf(k) >= 0; }); }) || null;
  }
  function partes(p, q) { var t = p.tomas.find(function (x) { return x.id === q.toma; }); return { t: t, s: q.apoyo ? t.apoyos.find(function (x) { return x.id === q.apoyo; }) : null }; }
  function seg(v) { return String(Math.round(v * 10) / 10).replace(".", ","); }

  function una(p, texto) {
    var o = limpio(texto), E = p.estilo, m, q, x, c;
    if (!o) return null;
    var mas = /\b(mas grande|agrand\w*|aument\w*|grandes?|sub\w*|mas (fuerte|alt\w)|duro)\b/.test(o), menos = /\b(mas pequen\w*|pequen\w*|achic\w*|reduc\w*|mas chic\w*|baj\w*|mas (suave|baj\w))\b/.test(o);
    var quitar = /\b(quit\w*|sin|elimin\w*|borr\w*|sac\w*)\b/.test(o), poner = /\b(pon\w*|vuelv\w*|activ\w*|con)\b/.test(o);
    // Textos literales: van con mayúsculas y tildes tal como los escribe
    if ((m = texto.match(/(?:cambi\w*|reemplaz\w*|corrig\w*|corrij\w*)\s+[«"“']?(.+?)[»"”']?\s+por\s+[«"“']?(.+?)[»"”']?\s*\.?$/i)) && !/^(el|la) (gancho|titulo|título)$/i.test(m[1])) {
      var de = limpio(m[1]), a = m[2], n = 0;
      function cam(s) { if (!s || limpio(s).indexOf(de) < 0) return s; var ps = s.split(/\s+/), k = de.split(" ").length; for (var i = 0; i + k <= ps.length; i++) if (limpio(ps.slice(i, i + k).join(" ")) === de) { var fin = (ps[i + k - 1].match(/[.,;:?!]+$/) || [""])[0]; ps.splice(i, k, a.replace(/[.,;:?!]+$/, "") + fin); n++; } return ps.join(" "); }
      p.gancho = cam(p.gancho);
      p.tomas.forEach(function (t) { var antes = t.texto; t.texto = cam(t.texto); if (t.texto !== antes) t.palabras = repartir(t.texto, t.a, t.b); t.letrero = cam(t.letrero); t.apoyos.forEach(function (s) { s.letrero = cam(s.letrero); }); });
      return n ? "Cambié «" + m[1] + "» por «" + a + "»" : null;
    }
    if (/\b(gancho|titulo|encabezado)\b/.test(o)) {
      if ((m = texto.match(/(?:gancho|t[ií]tulo|encabezado)\s*(?:que diga|diga|debe decir|dice|a|por|:|sea)\s*[:«"“']*\s*(.+?)[»"”']*\s*\.?$/i)) && m[1].length > 2 && !/^(arriba|abajo|la mitad|el centro)$/i.test(m[1])) { p.gancho = m[1]; return "El gancho ahora dice «" + m[1] + "»"; }
      if (/\b(centro|mitad|medio)\b/.test(o)) { E.ganchoPos = "centro"; E.ganchoFijo = true; return "Puse el gancho en el centro"; }
      if (/\b(arriba|sub\w*)\b/.test(o)) { E.ganchoPos = "arriba"; E.ganchoFijo = true; return "Puse el gancho arriba"; }
      if (/\bmas (tiempo|largo|rato)\b/.test(o)) { E.ganchoDur = tope(E.ganchoDur + 1, 1, 6); return "El gancho dura " + seg(E.ganchoDur) + " segundos"; }
      if (mas) { E.gancho = red(tope(E.gancho * (/\bmucho\b/.test(o) ? 1.45 : 1.22), 0.5, 2.2)); return "Agrandé el gancho"; }
      if (menos) { E.gancho = red(tope(E.gancho / 1.22, 0.5, 2.2)); return "Achiqué el gancho"; }
      if (quitar) { p.gancho = ""; return "Quité el gancho"; }
      return null;
    }
    if (/\b(subtitulos?|letras?|textos? de abajo)\b/.test(o)) {
      if (/\bmas grandes?\b|agrand/.test(o)) { E.sub = red(tope(E.sub * 1.2, 0.6, 2)); E.subs = true; return "Agrandé los subtítulos"; }
      if (/pequen|achic|chic/.test(o)) { E.sub = red(tope(E.sub / 1.2, 0.6, 2)); return "Achiqué los subtítulos"; }
      if (/\b(centro|mitad|medio|arriba|sub[ea]\w*)\b/.test(o) && !quitar) { E.subPos = "centro"; return "Subí los subtítulos al centro"; }
      if (/\b(abajo|baj\w*)\b/.test(o)) { E.subPos = "abajo"; return "Bajé los subtítulos"; }
      if (quitar) { E.subs = false; return "Quité los subtítulos"; }
      if (poner) { E.subs = true; return "Puse los subtítulos"; }
      return null;
    }
    if (/\bletreros?\b/.test(o)) {
      if (/\bmas grandes?\b|agrand/.test(o)) { E.letrero = red(tope(E.letrero * 1.2, 0.6, 2)); return "Agrandé los letreros"; }
      if (/pequen|achic|chic/.test(o)) { E.letrero = red(tope(E.letrero / 1.2, 0.6, 2)); return "Achiqué los letreros"; }
      if (quitar) { E.letreros = false; return "Quité los letreros"; }
      if (poner) { E.letreros = true; return "Puse los letreros"; }
      return null;
    }
    if (/\b(musica|cancion|pista)\b/.test(o)) {
      if (quitar) { E.musica = false; return "Quité la música"; }
      if (/\b(baj\w*|suave|menos)\b/.test(o)) { E.musicaVol = red(tope(E.musicaVol - 0.15, 0.05, 1)); return "Bajé la música"; }
      if (/\b(sub\w*|alta|fuerte|duro|mas)\b/.test(o)) { E.musica = true; E.musicaVol = red(tope(E.musicaVol + 0.15, 0.05, 1)); return "Subí la música"; }
      if (poner) { E.musica = true; return "Puse la música"; }
      return null;
    }
    if (/\b(voz|dialogo)\b/.test(o)) {
      if (menos) { E.voz = red(tope(E.voz - 0.2, 0.2, 2)); return "Bajé la voz"; }
      if (mas) { E.voz = red(tope(E.voz + 0.2, 0.2, 2)); return "Subí la voz"; }
      return null;
    }
    if (/\b(cierre|logo)\b/.test(o)) {
      if ((m = o.match(/(\d+|[a-z]+) segundos?/)) && numero(m[1])) { E.cierre = tope(numero(m[1]), 2, 8); return "El cierre con el logo dura " + E.cierre + " segundos"; }
      return null;
    }
    if (/\bmas (rapid\w|agil|dinamic\w)\b|\bmas (lent\w|despacio|calmad\w)\b/.test(o) && !/\btoma \d/.test(o)) {
      var k = /lent|despacio|calmad/.test(o) ? 1.25 : 0.8, toco = 0; E.toma = red(tope(E.toma * k, 1.2, 4));
      p.tomas.forEach(function (t) { c = clipDe(p, t.clip); if (c.rol === "habla") return; var d = tope((t.b - t.a) * k, 1, Math.min(4, c.dur)); t.a = red(tope(t.a, 0, c.dur - d)); t.b = red(t.a + d); toco++; });
      return toco ? (k < 1 ? "Hice las tomas más cortas" : "Hice las tomas más largas") : null;
    }
    if (/\b(toma|escena|plano|imagen|parte)s?\b/.test(o) || quitar || /\b(muev\w*|pas[ae]\w*|alarg\w*|acort\w*|acerc\w*|alej\w*)\b/.test(o)) {
      q = buscarPlano(p, o); if (!q) return null;
      if (q.falta) return { error: "Solo hay " + q.hay + " tomas. Dime una entre 1 y " + q.hay + "." };
      x = partes(p, q); c = clipDe(p, q.clip);
      var nom = q.habla ? "la toma " + q.n + ", donde hablas" : "la toma " + q.n + (q.nombre ? " («" + q.nombre + "»)" : "");
      if (/\b(acerc\w*|mas cerca)\b/.test(o)) { (x.s || x.t).zoom = red(tope(((x.s || x.t).zoom || 1) * 1.2, 1, 2.2)); return "Acerqué " + nom; }
      if (/\b(alej\w*|mas lejos)\b/.test(o)) { (x.s || x.t).zoom = red(tope(((x.s || x.t).zoom || 1) / 1.2, 1, 2.2)); return "Alejé " + nom; }
      if ((m = o.match(/\b(izquierda|derecha)\b/)) && !/antes|despues/.test(o)) { var z = x.s || x.t; z.encuadre = tope((z.encuadre == null ? 50 : z.encuadre) + (m[1] === "derecha" ? 20 : -20), 0, 100); return "Moví el encuadre de " + nom + " a la " + m[1]; }
      if (/\b(mas larga|alarg\w*|mas corta|acort\w*)\b/.test(o)) {
        if (q.habla && !x.s) return { error: "En " + nom + " la duración la manda tu frase. Para quitar la frase completa escribe «quita la toma " + q.n + "»." };
        var s = (m = o.match(/(\d+(?:[.,]\d+)?|[a-z]+) segundos?/)) && numero(m[1]) || 0.7; if (/corta|acort/.test(o)) s = -s;
        if (x.s) { var hasta = x.t.b - x.t.a - x.s.desde, d2 = tope(x.s.dur + s, 0.8, Math.min(c.dur, hasta)); if (d2 > c.dur - x.s.a) x.s.a = red(c.dur - d2); x.s.dur = red(d2); }
        else { var d1 = tope(x.t.b - x.t.a + s, 0.8, c.dur); x.t.a = red(tope(x.t.a, 0, c.dur - d1)); x.t.b = red(x.t.a + d1); }
        return (s > 0 ? "Alargué " : "Acorté ") + nom;
      }
      if (/\b(muev\w*|pas[ae]\w*|pon\w*)\b/.test(o)) {
        var i = p.tomas.indexOf(x.t), dest;
        if (x.s) return { error: "Esa imagen va encima de tu voz. Puedo quitarla, alargarla o acortarla." };
        if (/\b(principio|inicio|primero|comienzo)\b/.test(o)) dest = 0; else if (/\bfinal\b/.test(o)) dest = p.tomas.length;
        else if ((m = o.match(/(antes|despues) de (?:la )?(?:toma )?(\d+|[a-z]+)/)) && numero(m[2])) { var r = planos(p)[numero(m[2]) - 1]; if (!r) return null; dest = p.tomas.findIndex(function (t) { return t.id === r.toma; }) + (m[1] === "despues" ? 1 : 0); }
        else return null;
        p.tomas.splice(i, 1); if (dest > i) dest--; p.tomas.splice(dest, 0, x.t); return "Moví " + nom;
      }
      if (quitar) {
        if (x.s) x.t.apoyos.splice(x.t.apoyos.indexOf(x.s), 1);
        else { if (p.tomas.length < 2) return { error: "Es la única toma que queda." }; p.tomas.splice(p.tomas.indexOf(x.t), 1); }
        return "Quité " + nom + (q.habla && !x.s && x.t.texto ? ": «" + x.t.texto + "»" : "");
      }
    }
    return null;
  }
  /* Devuelve {proyecto,dicho} · {error} · null si hay que pedírselo a Claude. O se entiende toda la frase o no se toca nada. */
  function ordenar(p, texto) {
    var ps = String(texto).split(/\s*(?:[,;]|\.\s|\s+y\s+)\s*(?=(?:haz|pon|quita|sube|baja|cambia|mueve|alarga|acorta|agranda|achica|acerca|aleja)\w*\b)/i).filter(function (s) { return s.trim(); });
    var q = copia(p), d = [], r = null;
    for (var i = 0; ps.length > 1 && i < ps.length; i++) { r = una(q, ps[i]); if (!r) break; if (r.error) return r; d.push(r); }
    if (d.length > 1 && d.length === ps.length) return { proyecto: q, dicho: d.join(". ") };
    if (ps.length > 1 && d.length) return null;                                    // entendió solo una parte: mejor no tocar nada
    q = copia(p); r = una(q, texto);
    return !r ? null : r.error ? r : { proyecto: q, dicho: r };
  }

  /* Lo que devuelve Claude solo puede tocar la receta: estilo, gancho y tomas que usen grabaciones de este proyecto. */
  function aceptar(p, r) {
    if (!r || typeof r !== "object") return null;
    var q = copia(p), ids = {}; p.clips.forEach(function (c) { ids[c.id] = c; });
    if (typeof r.gancho === "string") q.gancho = r.gancho.slice(0, 90);
    if (r.estilo && typeof r.estilo === "object") Object.keys(ESTILO).forEach(function (k) { if (typeof r.estilo[k] === typeof ESTILO[k] && (typeof ESTILO[k] !== "number" || isFinite(r.estilo[k]))) q.estilo[k] = r.estilo[k]; });
    var L = { gancho: [.5, 2.2], ganchoDur: [1, 6], sub: [.6, 2], letrero: [.6, 2], toma: [1.2, 4], voz: [.2, 2], musicaVol: [.05, 1], cierre: [2, 8] };
    Object.keys(L).forEach(function (k) { q.estilo[k] = tope(q.estilo[k], L[k][0], L[k][1]); });
    if (Array.isArray(r.tomas)) {
      var ok = r.tomas.slice(0, 60).map(function (t) {
        var c = t && ids[t.clip]; if (!c) return null;
        var a = tope(+t.a || 0, 0, c.dur - 0.3), b = tope(+t.b || 0, a + 0.3, c.dur);
        return { id: nuevoId(), clip: c.id, a: red(a), b: red(b), texto: String(t.texto || "").slice(0, 600), palabras: repartir(t.texto, a, b), letrero: String(t.letrero || "").slice(0, 60), zoom: tope(+t.zoom || 1, 1, 2.2), encuadre: t.encuadre == null ? undefined : tope(+t.encuadre || 0, 0, 100),
          apoyos: (Array.isArray(t.apoyos) ? t.apoyos : []).map(function (s) { var k = s && ids[s.clip]; if (!k) return null; var d = tope(+s.dur || 0, 0.5, Math.min(k.dur, b - a)); return { id: nuevoId("a"), clip: k.id, a: red(tope(+s.a || 0, 0, k.dur - d)), desde: red(tope(+s.desde || 0, 0, b - a - 0.3)), dur: red(d), letrero: String(s.letrero || "").slice(0, 60), zoom: tope(+s.zoom || 1, 1, 2.2) }; }).filter(Boolean) };
      }).filter(Boolean);
      if (!ok.length) return null; q.tomas = ok;
    }
    return q;
  }
  /* Lo que se le manda a Claude: la receta y los textos. Nunca el video. */
  function resumen(p) {
    return { nombre: p.nombre, gancho: p.gancho || "", guion: p.guion || "", estilo: p.estilo, duracion: duracion(p),
      clips: p.clips.map(function (c) { return { clip: c.id, nombre: c.nombre, rol: c.rol, dur: c.dur, letrero: c.letrero || "", frases: c.frases }; }),
      tomas: (p.tomas || []).map(function (t) { return { clip: t.clip, a: t.a, b: t.b, texto: t.texto, letrero: t.letrero, zoom: t.zoom, encuadre: t.encuadre, apoyos: t.apoyos.map(function (s) { return { clip: s.clip, a: s.a, desde: s.desde, dur: s.dur, letrero: s.letrero, zoom: s.zoom }; }) }; }) };
  }

  /* ---------- Revisión antes de entregar ---------- */
  function revisar(p) {
    var r = [], ps = planos(p), d = duracion(p), txt = [p.gancho].concat(ps.map(function (x) { return x.letrero; }), (p.tomas || []).map(function (t) { return t.texto; })).join(" ");
    function di(ok, t) { r.push({ ok: ok, t: t }); }
    di(d <= MAX, d <= MAX ? "Dura " + seg(d) + " segundos, dentro del máximo de 50" : "Dura " + seg(d) + " segundos y el máximo es 50. Quita una toma o una frase.");
    var largas = ps.filter(function (x) { return !x.habla && x.fin - x.ini > 3.6; }).map(function (x) { return x.n; });
    di(!largas.length, largas.length ? "Hay tomas de más de 3 segundos y medio: " + largas.join(", ") : "Las tomas de apoyo duran lo justo");
    var vistos = {}, rep = []; ps.forEach(function (x) { if (x.habla) return; if (vistos[x.clip]) rep.push(x.n); vistos[x.clip] = 1; });
    di(!rep.length, rep.length ? "Se repite una grabación en la toma " + rep.join(", ") : "Ninguna toma se repite");
    if (/century ?21/i.test(txt)) di(false, "El texto menciona Century 21. Quítalo.");
    if (/\b(torre|apto|apartamento|interior)\s*\d+/i.test(txt)) di(false, "El texto da la torre o el número del apartamento. Quítalo.");
    if (!p.gancho) di(false, "Falta el gancho, la frase que se lee en los primeros segundos");
    var mudos = (p.tomas || []).filter(function (t) { return clipDe(p, t.clip).rol === "habla" && !t.texto; }).length;
    if (mudos) di(false, mudos + (mudos === 1 ? " frase está" : " frases están") + " sin subtítulo");
    return r;
  }

  /* ---------- Referencias: el ritmo, no el contenido ----------
     dif: diferencia entre cuadros seguidos (0 a 1), cada `paso` segundos. */
  function ritmo(dif, paso) {
    var m = dif.slice().sort(function (a, b) { return a - b; })[Math.floor(dif.length / 2)] || 0, cortes = [], ult = -9;
    dif.forEach(function (v, i) { var t = (i + 1) * paso; if (v > Math.max(0.12, m * 4) && t - ult > 0.35) { cortes.push(red(t)); ult = t; } });
    var dur = (dif.length + 1) * paso;
    return { dur: red(dur), cortes: cortes.length, toma: red(dur / (cortes.length + 1)), primero: cortes[0] || red(dur) };
  }
  function gusto(refs) {
    var v = refs.filter(function (r) { return r.ritmo; }).map(function (r) { return r.ritmo.toma; }).sort(function (a, b) { return a - b; });
    return v.length ? red(tope(v[Math.floor(v.length / 2)], 2, 3)) : null;      // su regla: tomas de 2 a 3 segundos
  }

  var api = { ESTILO: ESTILO, MAX: MAX, oir: oir, repartir: repartir, conGuion: conGuion, repetidas: repetidas, claves: claves, armar: armar, planos: planos, voces: voces, subtitulos: subtitulos, duracion: duracion, ordenar: ordenar, aceptar: aceptar, resumen: resumen, revisar: revisar, ritmo: ritmo, gusto: gusto, nuevoId: nuevoId, copia: copia, limpio: limpio, clipDe: clipDe };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.LomazReel = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
