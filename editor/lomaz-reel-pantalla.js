/* LoMaz Home — Editor de Reels: la pantalla.
   Las grabaciones, los borradores y los videos terminados se guardan en este aparato (IndexedDB).
   A la base (NUBE) solo va la receta: textos, tiempos y estilo, para seguir desde otro lado y para los pedidos a Claude. */
import * as V from "./lomaz-reel-video.js";
const R = globalThis.LomazReel, NUBE = globalThis.LomazReelNube, $ = id => document.getElementById(id), AQUI = import.meta.url;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const seg = v => (Math.round(v * 10) / 10).toString().replace(".", ","), foto = u => /^(data:image\/jpeg|blob:)/.test(u || "") ? u : "";
const IC = { sube: "M5 12l5-5 5 5", baja: "M5 8l5 5 5-5", quita: "M5 5l10 10M15 5L5 15", si: "M4 10.5l4 4 8-9", no: "M10 4v7M10 15v.01" }, ic = n => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + IC[n] + '"/></svg>';

/* ---------- Guardar en el aparato ---------- */
let bd; const caja = () => bd = bd || new Promise((ok, no) => { const q = indexedDB.open("lomaz-reels", 1); q.onupgradeneeded = () => ["proyectos", "archivos", "refs", "terminados", "ajustes"].forEach(n => q.result.createObjectStore(n)); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function hacer(n, modo, f) { const d = await caja(); return new Promise((ok, no) => { const t = d.transaction(n, modo), r = f(t.objectStore(n)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error("No se pudo guardar")); }); }
const leer = (n, k) => hacer(n, "readonly", s => s.get(k)), todos = n => hacer(n, "readonly", s => s.getAll()), poner = (n, k, v) => hacer(n, "readwrite", s => s.put(v, k)), borrar = (n, k) => hacer(n, "readwrite", s => s.delete(k));

let P = null, archivos = {}, logo, musica, miEstilo = {}, corriendo = null, rol = "habla", enlaceVideo = null, despierto = null;
const minis = new Map();

/* ---------- Voz a texto, en segundo plano ---------- */
let obrero, turno = 0;
function escribir(frases, avisa) {
  obrero = obrero || new Worker(new URL("lomaz-reel-voz.js", AQUI), { type: "module" }); const id = ++turno, r = [];
  return new Promise((ok, no) => {
    obrero.onerror = e => { obrero = null; no(new Error("La voz a texto no abrió en este aparato. " + (e.message || ""))); };
    obrero.onmessage = ({ data: m }) => { if (m.id !== id) return; if (m.bajando != null) avisa(m.bajando < 1 ? "Preparando la voz a texto, " + Math.round(m.bajando * 100) + " %. Solo pasa la primera vez." : "Escribiendo lo que dices"); if (m.texto != null) { r[m.i] = m.texto; avisa("Escribiendo lo que dices, frase " + (m.i + 1) + " de " + frases.length); } if (m.error) no(new Error(m.error)); if (m.listo) ok(r); };
    obrero.postMessage({ id, frases });
  });
}

/* ---------- Inicio ---------- */
async function inicio() {
  if (corriendo) corriendo.abort(); P = null; $("vProyecto").hidden = true; $("vInicio").hidden = false; const ps = (await todos("proyectos")).sort((a, b) => b.cambio - a.cambio), ts = (await todos("terminados")).sort((a, b) => b.fecha - a.fecha), rs = await todos("refs");
  $("listaProyectos").innerHTML = ps.length ? ps.map(p => '<li class="fila">' + (foto(p.mini) ? '<img src="' + p.mini + '" alt=""/>' : "") + '<div><h3>' + esc(p.nombre) + "</h3><p>" + (p.tomas && p.tomas.length ? "Armado, " + seg(R.duracion(p)) + " segundos" : p.clips.length + (p.clips.length === 1 ? " grabación" : " grabaciones")) + '</p></div><div class="acc" style="flex:none"><button type="button" class="btn btn-linea" data-hacer="abrir" data-id="' + esc(p.id) + '">Abrir</button><button type="button" class="btn btn-texto" data-hacer="borrarP" data-id="' + esc(p.id) + '">Borrar</button></div></li>').join("") : '<li class="vacio">Todavía no hay ninguno. Empieza con las tomas de un inmueble.</li>';
  $("listaTerminados").innerHTML = ts.length ? ts.map(t => '<li class="fila"><img src="' + foto(t.mini) + '" alt=""/><div><h3>' + esc(t.nombre) + "</h3><p>" + seg(t.dur) + " segundos, " + Math.round(t.video.size / 1048576) + ' MB</p></div><div class="acc" style="flex:none"><button type="button" class="btn btn-linea" data-hacer="verT" data-id="' + esc(t.id) + '">Ver</button><button type="button" class="btn btn-linea" data-hacer="bajarT" data-id="' + esc(t.id) + '">Guardar video</button><button type="button" class="btn btn-texto" data-hacer="portadaT" data-id="' + esc(t.id) + '">Guardar portada</button><button type="button" class="btn btn-texto" data-hacer="borrarT" data-id="' + esc(t.id) + '">Borrar</button></div></li>').join("") : '<li class="vacio">Aquí quedan los videos finales con su portada.</li>';
  $("listaRefs").innerHTML = rs.map(r => '<li><img src="' + foto(r.mini) + '" alt=""/><b>Un corte cada ' + seg(r.ritmo.toma) + " s</b>El primero, a los " + seg(r.ritmo.primero) + ' s<br><button type="button" class="btn btn-texto" data-hacer="borrarR" data-id="' + esc(r.id) + '">Quitar</button></li>').join("");
  pintarEstilo();
}
const talla = v => v > 1.05 ? "Más grande" : v < .95 ? "Más pequeño" : "Normal";
function pintarEstilo() { const E = Object.assign({}, R.ESTILO, miEstilo); $("miEstilo").innerHTML = [["Gancho", talla(E.gancho) + ", " + (E.ganchoPos === "centro" ? "en el centro" : "arriba")], ["Subtítulos", E.subs ? talla(E.sub) + ", " + (E.subPos === "centro" ? "en el centro" : "abajo") : "Sin subtítulos"], ["Tomas del lugar", "Cerca de " + seg(E.toma) + " s"], ["Música", E.musica ? "Al " + Math.round(E.musicaVol * 100) + " %" : "Sin música"], ["Cierre", "Logo de LoMaz, " + E.cierre + " s"]].map(a => "<div><dt>" + a[0] + "</dt><dd>" + a[1] + "</dd></div>").join(""); }

/* ---------- Proyecto ---------- */
async function guardar() { P.cambio = Date.now(); await poner("proyectos", P.id, P); if (NUBE) NUBE.guardar(P.id, P.nombre, R.resumen(P)).catch(() => { }); }
async function abrir(id) {
  P = await leer("proyectos", id); if (!P) return inicio(); archivos = {}; for (const c of P.clips) archivos[c.id] = await leer("archivos", c.id);
  $("vInicio").hidden = true; $("vProyecto").hidden = false; $("pNombre").textContent = P.nombre; $("pGancho").value = P.gancho || ""; $("pGuion").value = P.guion || ""; $("dGuion").open = !!P.guion; $("eArmar").textContent = $("dicho").textContent = $("eFinal").textContent = ""; scrollTo(0, 0);
  pintarClips(); $("ver").hidden = !(P.tomas && P.tomas.length); if (!$("ver").hidden) mostrar(); pedidos();
}
function pintarClips() {
  $("listaClips").innerHTML = P.clips.map((c, i) => '<li class="clip" data-id="' + esc(c.id) + '">' + (foto(c.mini) ? '<img src="' + c.mini + '" alt=""/>' : '<span class="espera"></span>') + '<p class="nom"><b>' + (c.rol === "habla" ? "Aquí hablas" : "Toma del lugar") + "</b>, " + (c.dur ? seg(c.dur) + " s" : "leyendo") + "</p>" + (c.rol === "habla" ? '<p class="nom">' + esc((c.frases || []).map(f => f.texto).join(" ") || c.nombre) + "</p>" : '<input list="lugares" data-letrero="' + esc(c.id) + '" value="' + esc(c.letrero || "") + '" placeholder="Qué se ve: sala, cocina…" aria-label="Qué se ve en esta toma" maxlength="50"/>') + '<div class="mov"><button type="button" data-hacer="sube" aria-label="Subir"' + (i ? "" : " disabled") + ">" + ic("sube") + '</button><button type="button" data-hacer="quitaC" aria-label="Quitar">' + ic("quita") + '</button><button type="button" data-hacer="baja" aria-label="Bajar"' + (i < P.clips.length - 1 ? "" : " disabled") + ">" + ic("baja") + "</button></div></li>").join("");
  $("bArmar").disabled = !P.clips.length || P.clips.some(c => !c.dur); $("bArmar").textContent = P.tomas && P.tomas.length ? "Armar de nuevo" : "Armar el Reel";
}
async function recibir(fs) {
  if (rol === "ref") { for (const f of fs) { $("listaRefs").insertAdjacentHTML("beforeend", "<li>Midiendo el ritmo</li>"); try { const m = await V.mirar(f, true); V.soltar(f); const id = R.nuevoId("r"); await poner("refs", id, { id, mini: m.mini, ritmo: m.ritmo }); } catch (e) { alerta(e.message); } } const g = R.gusto(await todos("refs")); if (g) { miEstilo.toma = g; await poner("ajustes", "estilo", miEstilo); } return inicio(); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  for (const f of fs) {
    const c = { id: R.nuevoId("c"), nombre: f.name.replace(/\.\w+$/, ""), rol, letrero: "" }; P.clips.push(c); archivos[c.id] = f; pintarClips();
    try { const m = await V.mirar(f); if (rol === "habla" && !m.sonido) throw new Error("«" + c.nombre + "» no tiene sonido. Agrégala como toma del lugar."); Object.assign(c, { dur: m.dur, w: m.w, h: m.h, mejor: m.mejor, mini: m.mini }); await poner("archivos", c.id, f); if (!P.mini) P.mini = m.mini; }
    catch (e) { P.clips.splice(P.clips.indexOf(c), 1); delete archivos[c.id]; estado("eArmar", /quota/i.test(e.name + e.message) ? "No queda espacio en este aparato para guardar «" + c.nombre + "». Borra un Reel viejo y vuelve a intentarlo." : e.message, 1); }
    pintarClips(); await guardar();
  }
}
function estado(id, t, mal) { $(id).textContent = t || ""; $(id).className = "estado" + (mal ? " mal" : ""); }
function alerta(t) { $("noPuede").textContent = t; $("noPuede").hidden = !t; }

async function armarTodo() {
  $("bArmar").disabled = true; velar(true);
  try {
    P.gancho = $("pGancho").value.trim(); P.guion = $("pGuion").value.trim(); const faltan = P.clips.filter(c => c.rol === "habla" && !c.frases);
    for (const c of faltan) { estado("eArmar", "Buscando dónde hablas y quitando silencios"); const x = await V.sonido(archivos[c.id]); c.frases = R.oir(x, 16000); if (c.frases.length) { const t = await escribir(c.frases.map(f => x.slice(f.a * 16000 | 0, f.b * 16000 | 0)), s => estado("eArmar", s)); c.frases.forEach((f, i) => f.texto = t[i] || ""); c.frases = R.repetidas(c.frases); } }
    if (P.guion) { const fs = P.clips.filter(c => c.rol === "habla").flatMap(c => c.frases.filter(f => !f.fuera)), g = R.conGuion(fs, P.guion); fs.forEach((f, i) => f.texto = g[i].texto); }
    const n = R.armar(P); if (!n.tomas.length) throw new Error("No quedó ninguna toma. Agrega grabaciones de más de un segundo."); recordar(); P = n; await guardar(); estado("eArmar", ""); pintarClips(); $("ver").hidden = false; mostrar(); $("ver").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
  } catch (e) { estado("eArmar", e.message, 1); }
  $("bArmar").disabled = false; velar(false);
}
function recordar() { if (!P.tomas) return; P.antes = (P.antes || []).concat([{ gancho: P.gancho, estilo: P.estilo, tomas: P.tomas }]).slice(-20); }
async function velar(si) { try { if (si) despierto = await navigator.wakeLock.request("screen"); else if (despierto) { await despierto.release(); despierto = null; } } catch (e) { } }

/* ---------- Mostrar y corregir ---------- */
async function mostrar() {
  const ps = R.planos(P); $("bDeshacer").disabled = !(P.antes && P.antes.length); $("pGancho").value = P.gancho || "";
  $("revision").innerHTML = R.revisar(P).map(r => '<li class="' + (r.ok ? "" : "no") + '">' + ic(r.ok ? "si" : "no") + "<span>" + esc(r.t) + "</span></li>").join("");
  $("ideas").innerHTML = ["Haz el gancho más grande", "Baja la música", ps.length > 2 ? "Quita la toma " + Math.min(3, ps.length) : "", "Sube los subtítulos"].filter(Boolean).map(t => '<button type="button" data-hacer="idea">' + t + "</button>").join("");
  $("frases").innerHTML = P.clips.filter(c => c.rol === "habla").flatMap(c => (c.frases || []).map((f, i) => '<div class="frase' + (f.fuera ? " no" : "") + '"><input type="checkbox" data-frase="' + esc(c.id) + ":" + i + '" aria-label="Usar esta frase"' + (f.fuera ? "" : " checked") + '/><textarea rows="2" data-texto="' + esc(c.id) + ":" + i + '" aria-label="Texto de la frase">' + esc(f.texto) + "</textarea></div>")).join(""); $("dFrases").hidden = !$("frases").innerHTML;
  $("tira").innerHTML = ps.map((q, i) => '<button type="button" data-hacer="ir" data-t="' + q.ini + '" aria-label="Toma ' + q.n + '"><img data-m="' + i + '" alt=""/><span><b>' + q.n + "</b> " + seg(q.fin - q.ini) + " s</span></button>").join("");
  borrador(); for (const [i, q] of ps.entries()) { const k = q.clip + ":" + Math.round(q.a * 4); try { if (!minis.has(k)) minis.set(k, await V.cuadroMini(archivos[q.clip], q.a + .15)); const m = $("tira").querySelector('[data-m="' + i + '"]'); if (m) m.src = minis.get(k); } catch (e) { } }
}
async function borrador() {
  if (corriendo) corriendo.abort(); const yo = corriendo = new AbortController(), v = $("video"); v.pause(); v.hidden = true; $("avance").hidden = false; $("barra").style.transform = "scaleX(0)"; $("avanceTexto").textContent = "Armando el borrador"; $("bFinal").disabled = true;
  try {
    await V.cuadro(P, archivos, logo, Math.min(1.2, R.duracion(P) / 3), $("lienzo"));
    const r = await V.sacar(P, archivos, { logo, musica, escala: .5, senal: yo.signal, avisa: (a, t) => { $("barra").style.transform = "scaleX(" + a + ")"; $("avanceTexto").textContent = t; } }); if (yo.signal.aborted) return;
    if (enlaceVideo) URL.revokeObjectURL(enlaceVideo); v.src = enlaceVideo = URL.createObjectURL(r.blob); v.hidden = false; $("avance").hidden = true; $("bFinal").disabled = false; globalThis.__ultimo = { seg: r.seg, total: r.total, mb: r.blob.size / 1048576 };
  } catch (e) { if (e.name === "AbortError" || yo.signal.aborted) return; $("avanceTexto").textContent = "No se pudo armar: " + e.message; }
}
async function corregir(t) {
  t = t.trim(); if (!t) return; if (/^(deshaz\w*|deshacer|vuelve atr[aá]s|devu[eé]lve\w*)$/i.test(t)) { $("iPedir").value = ""; return deshacer(); }
  const r = R.ordenar(P, t);
  if (r && r.error) { $("dicho").textContent = r.error; return; }
  if (r) { recordar(); const antes = P.antes; P = r.proyecto; P.antes = antes; $("iPedir").value = ""; $("dicho").textContent = r.dicho + "."; await guardar(); return mostrar(); }
  if (!NUBE) { $("dicho").textContent = "Esa corrección todavía no la sé hacer sola. Escríbesela a Claude en tu canal de marketing."; return; }
  try { $("dicho").textContent = "Enviando"; await NUBE.pedir({ proyecto: P.id, nombre: P.nombre, texto: t.slice(0, 600), receta: R.resumen(P), hoja: await hoja() }); $("iPedir").value = ""; $("dicho").textContent = "Esa la hace Claude. Quedó anotada y el cambio aparece aquí cuando la termine."; }
  catch (e) { $("dicho").textContent = "No se pudo enviar. Revisa tu conexión y vuelve a intentarlo."; }
}
/* Una lámina con un cuadro pequeño por toma, para que Claude vea de qué habla la corrección. */
async function hoja() { const ps = R.planos(P).slice(0, 18), c = document.createElement("canvas"); c.width = 120 * Math.min(6, ps.length); c.height = 213 * Math.ceil(ps.length / 6); const x = c.getContext("2d"); for (const [i, q] of ps.entries()) { const im = new Image(); im.src = minis.get(q.clip + ":" + Math.round(q.a * 4)) || ""; try { await im.decode(); x.drawImage(im, i % 6 * 120, Math.floor(i / 6) * 213, 120, 213); } catch (e) { } } return c.toDataURL("image/jpeg", .6); }
async function deshacer() { const a = P.antes && P.antes.pop(); if (!a) return; Object.assign(P, a); $("dicho").textContent = "Volví a como estaba."; await guardar(); mostrar(); }

/* ---------- Pedidos a Claude ---------- */
let dejar; function pedidos() {
  if (dejar) dejar(); dejar = null; $("listaPedidos").innerHTML = ""; if (!NUBE) return; const mio = P.id;
  dejar = NUBE.escuchar(mio, l => { if (!P || P.id !== mio) return; $("listaPedidos").innerHTML = l.map(q => '<li class="fila" data-id="' + esc(q.id) + '"><div><h3>' + esc(q.texto) + "</h3><p>" + (q.estado === "lista" ? esc(q.dicho || "Listo") : q.estado === "pregunta" ? esc(q.dicho) : "La tiene Claude") + "</p></div>" + (q.estado === "lista" && !(P.puestos || []).includes(q.id) ? '<button type="button" class="btn btn-oro" data-hacer="ponerR">Ver el cambio</button>' : "") + "</li>").join(""); pedidos.l = l; });
}
async function ponerRespuesta(id) { const q = pedidos.l.find(x => x.id === id), n = q && R.aceptar(P, q.respuesta); if (!n) { $("dicho").textContent = "Ese cambio ya no sirve para las grabaciones que hay. Pídelo otra vez."; return; } recordar(); const antes = P.antes; P = n; P.antes = antes; P.puestos = (P.puestos || []).concat(id); $("dicho").textContent = q.dicho || "Listo."; await guardar(); mostrar(); pedidos(); }

/* ---------- Final ---------- */
async function final() {
  const malos = R.revisar(P).filter(r => !r.ok && /Century|torre|máximo es 50/.test(r.t)); if (malos.length) { estado("eFinal", malos[0].t, 1); return; }
  if (corriendo) corriendo.abort(); const yo = corriendo = new AbortController(); $("bFinal").disabled = true; velar(true); estado("eFinal", "Sacando el video en alta calidad. Deja esta página abierta.");
  try {
    const r = await V.sacar(P, archivos, { logo, musica, senal: yo.signal, avisa: a => estado("eFinal", "Sacando el video en alta calidad, " + Math.round(a * 100) + " %. Deja esta página abierta.") }); if (!(await V.primerCuadroClaro(r.blob))) throw new Error("El video empieza en negro. Cambia la primera toma.");
    const por = await V.portada(P, archivos, logo), id = R.nuevoId("f"), mini = await V.cuadroMini(r.blob, Math.min(1.5, r.total / 3)); V.soltar(r.blob);
    await poner("terminados", id, { id, nombre: P.nombre, video: r.blob, portada: por, mini, dur: r.total, fecha: Date.now() }); globalThis.__final = { seg: r.seg, total: r.total, mb: r.blob.size / 1048576 };
    estado("eFinal", "Listo en " + Math.round(r.seg) + " segundos. Está en Terminados con su portada."); $("eFinal").insertAdjacentHTML("beforeend", ' <button type="button" class="btn btn-linea" data-hacer="bajarT" data-id="' + id + '">Guardar video</button>');
  } catch (e) { if (e.name !== "AbortError") estado("eFinal", e.message, 1); }
  $("bFinal").disabled = false; velar(false);
}
const nombreArchivo = (t, x) => (R.limpio(t.nombre).replace(/ /g, "-") || "reel") + x;
async function bajar(blob, nombre) {
  if (globalThis.LomazReelBajar) return globalThis.LomazReelBajar(blob, nombre);
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
function ventana(html, boton, f) { $("dlgF").innerHTML = html + '<div class="pie"><button type="button" class="btn btn-texto" data-hacer="cerrar">' + (boton ? "Cancelar" : "Cerrar") + "</button>" + (boton ? '<button type="submit" class="btn btn-oro">' + boton + "</button>" : "") + "</div>"; $("dlgF").onsubmit = async e => { e.preventDefault(); $("dlg").close(); await f(); }; $("dlg").showModal(); }

/* ---------- Botones ---------- */
const HACER = {
  async nuevo() { const l = NUBE && NUBE.inmuebles ? await NUBE.inmuebles().catch(() => []) : []; ventana('<h2 id="dlgT">Empezar un Reel</h2>' + (l.length ? '<label class="campo" for="nInm">Inmueble<span>Déjalo vacío si es un tema</span></label><select id="nInm"><option value=""></option>' + l.map(i => '<option value="' + esc(i.id) + '">' + esc(i.nombre) + "</option>").join("") + "</select><br><br>" : "") + '<label class="campo" for="nNom">Nombre<span>El inmueble o el tema del video</span></label><input id="nNom" maxlength="80" autocomplete="off" placeholder="Casa en Cota"/>', "Empezar", async () => { const s = $("nInm"), nom = $("nNom").value.trim() || (s && s.value ? s.selectedOptions[0].textContent : "") || "Reel sin nombre"; const id = crypto.randomUUID ? crypto.randomUUID() : R.nuevoId("p"); await poner("proyectos", id, { id, nombre: nom, inmueble: s && s.value || null, gancho: "", guion: "", clips: [], estilo: Object.assign({}, R.ESTILO, miEstilo), cambio: Date.now() }); abrir(id); }); },
  abrir: b => abrir(b.dataset.id), inicio, cerrar: () => $("dlg").close(),
  borrarP(b) { ventana('<h2 id="dlgT">Borrar este Reel</h2><p class="que">Se borran las copias de las grabaciones que guardó el editor. Los videos de tu galería no se tocan.</p>', "Borrar", async () => { const p = await leer("proyectos", b.dataset.id); for (const c of p.clips) await borrar("archivos", c.id); await borrar("proyectos", p.id); inicio(); }); },
  borrarT(b) { ventana('<h2 id="dlgT">Borrar este video</h2><p class="que">Si no lo guardaste en tu galería, se pierde.</p>', "Borrar", async () => { await borrar("terminados", b.dataset.id); inicio(); }); },
  async borrarR(b) { await borrar("refs", b.dataset.id); inicio(); },
  async verT(b) { const t = await leer("terminados", b.dataset.id), u = URL.createObjectURL(t.video); ventana('<h2 id="dlgT">' + esc(t.nombre) + '</h2><video src="' + u + '" controls playsinline style="width:100%;max-height:70vh;border-radius:12px"></video>'); $("dlg").onclose = () => { URL.revokeObjectURL(u); $("dlgF").innerHTML = ""; $("dlg").onclose = null; }; },
  async bajarT(b) { const t = await leer("terminados", b.dataset.id); try { await bajar(t.video, nombreArchivo(t, ".mp4")); } catch (e) { alerta("No se guardó el video. " + (e.message || "")); } }, async portadaT(b) { const t = await leer("terminados", b.dataset.id); try { await bajar(t.portada, nombreArchivo(t, "-portada.jpg")); } catch (e) { alerta("No se guardó la portada."); } },
  ref() { rol = "ref"; $("fVideos").click(); }, habla() { rol = "habla"; $("fVideos").click(); }, apoyo() { rol = "apoyo"; $("fVideos").click(); },
  async estiloBase() { miEstilo = {}; await poner("ajustes", "estilo", miEstilo); pintarEstilo(); }, async guardarEstilo() { miEstilo = Object.assign({}, P.estilo); await poner("ajustes", "estilo", miEstilo); $("dicho").textContent = "Guardado. Tus próximos Reels empiezan así."; },
  sube(b) { mover(b, -1); }, baja(b) { mover(b, 1); }, async quitaC(b) { const id = b.closest("li").dataset.id; P.clips = P.clips.filter(c => c.id !== id); await borrar("archivos", id); delete archivos[id]; if (P.tomas) { P.tomas = P.tomas.filter(t => t.clip !== id); P.tomas.forEach(t => t.apoyos = t.apoyos.filter(s => s.clip !== id)); P.antes = []; if (P.tomas.length) mostrar(); else $("ver").hidden = true; } pintarClips(); guardar(); },
  armar: armarTodo, deshacer, final, idea: b => corregir(b.textContent), ir(b) { const v = $("video"); if (!v.hidden) { v.currentTime = +b.dataset.t + .05; v.play().catch(() => { }); } else V.cuadro(P, archivos, logo, +b.dataset.t + .1, $("lienzo")); }, ponerR: b => ponerRespuesta(b.closest("li").dataset.id)
};
function mover(b, d) { const i = P.clips.findIndex(c => c.id === b.closest("li").dataset.id), c = P.clips.splice(i, 1)[0]; P.clips.splice(i + d, 0, c); pintarClips(); guardar(); }
document.addEventListener("click", async e => { const b = e.target.closest("[data-hacer]"); if (!b || !HACER[b.dataset.hacer]) return; try { await HACER[b.dataset.hacer](b); } catch (x) { alerta("Algo falló: " + x.message); console.error(x); } });
document.addEventListener("change", async e => {
  const t = e.target; if (t.id === "fVideos") { const fs = [...t.files]; t.value = ""; return recibir(fs); } if (!P) return;
  if (t.dataset.letrero) { const c = P.clips.find(c => c.id === t.dataset.letrero); c.letrero = t.value.trim(); if (P.tomas) { P.tomas.forEach(q => { if (q.clip === c.id) q.letrero = c.letrero; q.apoyos.forEach(s => { if (s.clip === c.id) s.letrero = c.letrero; }); }); mostrar(); } return guardar(); }
  if (t.id === "pGancho") { if (P.tomas && t.value.trim() !== P.gancho) { recordar(); P.gancho = t.value.trim(); mostrar(); } else P.gancho = t.value.trim(); return guardar(); } if (t.id === "pGuion") { P.guion = t.value.trim(); return guardar(); }
  const k = t.dataset.frase || t.dataset.texto; if (k) { const [id, i] = k.split(":"), f = P.clips.find(c => c.id === id).frases[i]; if (t.dataset.frase) f.fuera = !t.checked; else f.texto = t.value.trim(); recordar(); const antes = P.antes; if (t.dataset.frase) { P = R.armar(P); P.antes = antes; } else P.tomas.forEach(q => { if (q.clip === id && q.frase == i) { q.texto = f.texto; q.palabras = R.repartir(f.texto, q.a, q.b); } }); await guardar(); mostrar(); }
});
$("fPedir").addEventListener("submit", e => { e.preventDefault(); corregir($("iPedir").value); });
$("video").addEventListener("timeupdate", () => { const t = $("video").currentTime, l = [...$("tira").children]; l.forEach((b, i) => { const si = t >= +b.dataset.t && (!l[i + 1] || t < +l[i + 1].dataset.t); if (si !== (b.getAttribute("aria-current") === "true")) b.setAttribute("aria-current", si); }); });

(async () => {
  try {
    miEstilo = (await leer("ajustes", "estilo")) || {}; logo = new Image(); logo.src = new URL("marca/logo-cierre.png", AQUI).href; await logo.decode(); musica = await (await fetch(new URL("marca/musica-lomaz.mp3", AQUI))).blob();
    if (!(await V.puede())) alerta("Este navegador no puede sacar el video. Abre esta página en Chrome, en tu celular o en el computador.");
    await inicio();
  } catch (e) { alerta("El editor no pudo abrir: " + e.message); console.error(e); }
  globalThis.__listo = true;
})();
/* Empieza un Reel con archivos ya escogidos: [{archivo, rol, letrero}] */
export async function empezar(nombre, gancho, lista) {
  const id = R.nuevoId("p"); await poner("proyectos", id, { id, nombre, gancho, guion: "", clips: [], estilo: Object.assign({}, R.ESTILO, miEstilo), cambio: Date.now() }); await abrir(id);
  for (const x of lista) { rol = x.rol; const n = P.clips.length; await recibir([x.archivo]); if (P.clips[n]) P.clips[n].letrero = x.letrero || ""; } await guardar(); pintarClips();
}
