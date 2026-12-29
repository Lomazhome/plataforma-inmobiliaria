/* LoMaz Home — Editor de Reels: leer las grabaciones, dibujar y sacar el MP4.
   Todo pasa en el aparato con las funciones de video del navegador (WebCodecs) y Mediabunny (licencia MPL-2.0). */
import { Input, BlobSource, ALL_FORMATS, VideoSampleSink, AudioBufferSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio, canEncodeVideo } from "mediabunny";
const R = globalThis.LomazReel, NAVY = "#0d1c39", ORO = "#c9a96e", CREMA = "#fafaf9";
export const ANCHO = 1080, ALTO = 1920, FPS = 30;

export async function puede() {
  if (!("VideoEncoder" in globalThis) || !("VideoDecoder" in globalThis)) return false;
  try { return await canEncodeVideo("avc", { width: ANCHO, height: ALTO, bitrate: 7e6 }); } catch (e) { return false; }
}
const abiertos = new Map();
async function abrir(blob) {
  if (abiertos.has(blob)) return abiertos.get(blob);
  const pr = (async () => {
    const i = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS }), v = await i.getPrimaryVideoTrack(), a = await i.getPrimaryAudioTrack();
    if (v && !(await v.canDecode())) throw new Error("Este aparato no puede abrir ese formato de video. Graba en 1080p o 4K normal, sin HDR.");
    return { v, a: a && await a.canDecode() ? a : null, vs: v && new VideoSampleSink(v), as: a && new AudioBufferSink(a), ini: v ? await v.getFirstTimestamp() : 0, dur: await i.computeDuration() };
  })();
  abiertos.set(blob, pr); pr.catch(() => abiertos.delete(blob)); return pr;
}
export function soltar(blob) { abiertos.delete(blob); }

/* Un pedazo de sonido en mono, a la frecuencia pedida. */
async function pedazo(as, a, b, hz) {
  const n = Math.max(1, Math.ceil((b - a) * hz)), o = new OfflineAudioContext(1, n, hz); let hay = false;
  for await (const w of as.buffers(Math.max(0, a), b)) { const s = o.createBufferSource(); s.buffer = w.buffer; s.connect(o.destination); const t = w.timestamp - a; if (t >= 0) s.start(t); else s.start(0, -t); hay = true; }
  return hay ? (await o.startRendering()).getChannelData(0) : new Float32Array(n);
}
export async function sonido(blob, hz = 16000) { const f = await abrir(blob); return f.a ? pedazo(f.as, 0, f.dur, hz) : new Float32Array(0); }

function claridad(x, w, h) { const d = x.getImageData(0, 0, w, h).data; let s = 0, e = 0, ant = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; s += l; if (i % (w * 4)) e += Math.abs(l - ant); ant = l; } const n = d.length / 4; return { luz: s / n, detalle: e / n }; }
function lienzo(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
/* Mira la grabación por encima: portada pequeña, el mejor momento (luz, detalle y cámara quieta) y el ritmo de cortes. */
export async function mirar(blob, conRitmo) {
  const f = await abrir(blob); if (!f.v) throw new Error("Ese archivo no tiene video.");
  const w = f.v.displayWidth, h = f.v.displayHeight, k = 24, c = lienzo(k, 40), x = c.getContext("2d", { willReadFrequently: true });
  const paso = conRitmo ? 0.1 : Math.max(0.25, f.dur / 24), ts = []; for (let t = 0; t < f.dur - 0.02 && ts.length < 1200; t += paso) ts.push(f.ini + t);
  const m = [], dif = []; let ant = null, i = 0;
  for await (const s of f.vs.samplesAtTimestamps(ts)) {
    if (s) { s.draw(x, 0, 0, k, 40); s.close(); const d = x.getImageData(0, 0, k, 40).data; let q = 0; if (ant) { for (let j = 0; j < d.length; j += 4) q += Math.abs(d[j] - ant[j]) + Math.abs(d[j + 1] - ant[j + 1]) + Math.abs(d[j + 2] - ant[j + 2]); q /= (d.length / 4) * 765; dif.push(q); } ant = d; m.push({ t: ts[i] - f.ini, q, ...claridad(x, k, 40) }); }
    i++;
  }
  let mejor = f.dur / 2, pm = -1e9; m.forEach((a, j) => { const v = m.slice(Math.max(0, j - 2), j + 3), p = v.reduce((s, b) => s + b.detalle * 1.5 + Math.min(150, b.luz) * .25 - b.q * 200, 0) / v.length - (a.t < 0.4 || a.t > f.dur - 0.4 ? 8 : 0); if (p > pm) { pm = p; mejor = a.t; } });
  return { dur: Math.round(f.dur * 1000) / 1000, w, h, mejor: Math.round(mejor * 100) / 100, sonido: !!f.a, mini: await cuadroMini(blob, mejor), ritmo: conRitmo ? R.ritmo(dif, paso) : undefined };
}
export async function cuadroMini(blob, t) { const f = await abrir(blob), s = await f.vs.getSample(f.ini + t), c = lienzo(180, 320); if (s) { cubrir(c.getContext("2d"), s, 180, 320, 50, 1); s.close(); } return c.toDataURL("image/jpeg", .72); }

function cubrir(x, s, W, H, enc = 50, zoom = 1) {
  const w = s.displayWidth, h = s.displayHeight, k = Math.max(W / w, H / h) * zoom, sw = W / k, sh = H / k;
  s.draw(x, (w - sw) * (enc == null ? 50 : enc) / 100, (h - sh) * (zoom > 1 ? .28 : .5), sw, sh, 0, 0, W, H);
}
const suave = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/* ---------- Letras ---------- */
function renglones(x, t, max) { const r = []; let l = ""; for (const p of t.split(/\s+/)) { const q = l ? l + " " + p : p; if (x.measureText(q).width > max && l) { r.push(l); l = p; } else l = q; } if (l) r.push(l); return r; }
function encoger(x, t, fuente, tam, max, filas) { let r; for (; ;) { x.font = fuente(tam); r = renglones(x, t, max); if ((r.length <= filas && r.every(l => x.measureText(l).width <= max)) || tam < 30) break; tam *= .94; }
  for (let m = max * .96; r.length > 1 && m > max * .4; m *= .96) { const q = renglones(x, t, m); if (q.length > r.length || q.some(l => x.measureText(l).width > m)) break; r = q; }   // renglones parejos, sin palabra suelta
  return { r, tam }; }
function letras(x, r, cx, y, alto) { r.forEach((l, i) => x.fillText(l, cx, y + i * alto)); }
function sombra(x, si) { x.shadowColor = si ? "rgba(5,10,18,.75)" : "transparent"; x.shadowBlur = si ? 22 : 0; x.shadowOffsetY = si ? 3 : 0; }
function textos(x, p, L, t, fin) {
  const E = p.estilo, W = ANCHO; x.save(); x.textAlign = "center"; x.textBaseline = "alphabetic";
  const finG = p.gancho ? Math.min(E.ganchoDur, fin) : 0, q = L.planos.find(a => t >= a.ini && t < a.fin);
  if (t < finG) {
    const a = t < finG - .25 ? 1 : (finG - t) / .25, g = encoger(x, p.gancho, s => "700 " + s + "px 'Cormorant Garamond',Georgia,serif", 104 * E.gancho, W - 150, 4), al = g.tam * 1.02, h = g.r.length * al, y = E.ganchoPos === "centro" ? ALTO * .5 - h / 2 : 300;
    x.globalAlpha = a; const v = x.createLinearGradient(0, y - 230, 0, y + h + 190); v.addColorStop(0, "rgba(13,27,46,0)"); v.addColorStop(.3, "rgba(13,27,46,.5)"); v.addColorStop(.7, "rgba(13,27,46,.5)"); v.addColorStop(1, "rgba(13,27,46,0)"); x.fillStyle = v; x.fillRect(0, y - 230, W, h + 420);
    sombra(x, 1); x.fillStyle = CREMA; letras(x, g.r, W / 2, y + g.tam * .8, al); sombra(x, 0); x.fillStyle = ORO; const u = suave(t / .5); x.fillRect(W / 2 - 60 * u, y + h + 26, 120 * u, 5); x.globalAlpha = 1;
  } else if (E.letreros && q && q.letrero) {
    const a = Math.min(1, (t - Math.max(q.ini, finG)) / .25, (q.fin - t) / .2 + .2), g = encoger(x, q.letrero, s => "700 " + s + "px 'Cormorant Garamond',Georgia,serif", 92 * E.letrero, W - 200, 2), y = 340, al = g.tam * 1.04, b = y + (g.r.length - 1) * al;
    x.globalAlpha = Math.max(0, a); const v = x.createLinearGradient(0, y - 230, 0, b + 170); v.addColorStop(0, "rgba(13,27,46,0)"); v.addColorStop(.5, "rgba(13,27,46,.4)"); v.addColorStop(1, "rgba(13,27,46,0)"); x.fillStyle = v; x.fillRect(0, y - 230, W, b - y + 400); sombra(x, 1); x.fillStyle = CREMA; letras(x, g.r, W / 2, y, al); x.fillStyle = ORO; x.fillRect(W / 2 - 45, y + (g.r.length - 1) * al + 26, 90, 4); sombra(x, 0); x.globalAlpha = 1;
  }
  const s = E.subs && L.subs.find(a => t >= a.ini && t < a.fin);
  if (s && t < fin) {
    const g = encoger(x, s.t, z => "600 " + z + "px Inter,system-ui,sans-serif", 64 * E.sub, W - 190, 2), al = g.tam * 1.22, y = E.subPos === "centro" && !(t < finG && E.ganchoPos === "centro") ? ALTO * .53 : ALTO * .715;
    x.lineJoin = "round"; x.lineWidth = g.tam * .17; x.strokeStyle = "rgba(10,20,36,.88)"; g.r.forEach((l, i) => x.strokeText(l, W / 2, y + i * al)); x.fillStyle = "#fff"; letras(x, g.r, W / 2, y, al);
  }
  x.restore();
}
/* El cierre: la última imagen se funde en azul marino y el logo entra y se asienta. */
const TR = 1.1;
function cierre(x, logo, t, fin) {
  const u = suave((t - (fin - TR)) / TR); if (u <= 0) return; x.save(); x.globalAlpha = t >= fin ? 1 : .85 * u; x.fillStyle = NAVY; x.fillRect(0, 0, ANCHO, ALTO);
  const a = suave((t - (fin - TR / 2)) / (TR / 2 + .2)); if (a > 0) { x.globalAlpha = a; const z = 1.035 - .035 * (1 - Math.pow(1 - Math.min(1, Math.max(0, (t - fin + TR / 2) / 4)), 3)), k = Math.max(ANCHO / logo.width, ALTO / logo.height) * z; x.imageSmoothingQuality = "high"; x.drawImage(logo, (ANCHO - logo.width * k) / 2, (ALTO - logo.height * k) / 2, logo.width * k, logo.height * k); }
  x.restore();
}
export async function fuentes() { try { await Promise.all(["700 90px 'Cormorant Garamond'", "600 50px Inter"].map(f => document.fonts.load(f, "áéñ"))); } catch (e) {} }

/* Un cuadro suelto, para ver el cambio enseguida o para la portada. */
export async function cuadro(p, archivos, logo, t, c, sinTexto) {
  const L = { planos: R.planos(p), subs: R.subtitulos(p) }, total = R.duracion(p), fin = total - p.estilo.cierre, x = c.getContext("2d"); await fuentes();
  const q = L.planos.find(a => t >= a.ini && t < a.fin) || L.planos.at(-1); x.setTransform(c.width / ANCHO, 0, 0, c.height / ALTO, 0, 0); x.fillStyle = NAVY; x.fillRect(0, 0, ANCHO, ALTO);
  if (q && t < fin) { const f = await abrir(archivos[q.clip]), s = await f.vs.getSample(f.ini + Math.min(q.a + t - q.ini, f.dur - .04)); if (s) { cubrir(x, s, ANCHO, ALTO, q.encuadre, q.zoom); s.close(); } }
  if (!sinTexto) { textos(x, p, L, t, fin); cierre(x, logo, t, fin); }
}

async function mezcla(p, archivos, musica, total) {
  const hz = 48000, o = new OfflineAudioContext(2, Math.ceil(total * hz), hz), E = p.estilo, vs = R.voces(p), fin = total - E.cierre;
  const lim = o.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12; lim.connect(o.destination);
  for (const v of vs) {
    const f = await abrir(archivos[v.clip]); if (!f.a) continue;
    const d = await pedazo(f.as, v.a, v.b, hz); let s = 0, m = 0; const xs = []; for (let i = 0; i + 960 < d.length; i += 960) { s = 0; for (let j = i; j < i + 960; j++) { s += d[j] * d[j]; m = Math.max(m, Math.abs(d[j])); } xs.push(s / 960); }
    xs.sort((a, b) => a - b); const rms = Math.sqrt(xs[Math.floor(xs.length * .75)] || 1e-6), g = Math.min(.13 / rms, 8) * E.voz;           // cada frase queda igual de fuerte
    const b = o.createBuffer(1, d.length, hz); b.copyToChannel(d, 0); const n = o.createBufferSource(), k = o.createGain(); n.buffer = b; k.gain.setValueAtTime(0, v.ini); k.gain.linearRampToValueAtTime(g, v.ini + .02); k.gain.setValueAtTime(g, Math.max(v.ini + .02, v.ini + v.b - v.a - .03)); k.gain.linearRampToValueAtTime(0, v.ini + v.b - v.a); n.connect(k).connect(lim); n.start(v.ini);
  }
  if (E.musica && musica) {
    const b = await o.decodeAudioData(await musica.arrayBuffer()), n = o.createBufferSource(), k = o.createGain(), alto = E.musicaVol * .9, bajo = E.musicaVol * .2; n.buffer = b; n.loop = true; n.connect(k).connect(lim); n.start(0);
    k.gain.setValueAtTime(vs.length && vs[0].ini < .3 ? bajo : alto, 0); let ult = -1;
    vs.forEach((v, i) => { const s = vs[i + 1], f = v.ini + v.b - v.a; if (v.ini > .3 && v.ini - ult > .3) { k.gain.setValueAtTime(alto, v.ini - .25); k.gain.linearRampToValueAtTime(bajo, v.ini); } if (!s || s.ini - f > .3) { k.gain.setValueAtTime(bajo, f); k.gain.linearRampToValueAtTime(alto, f + .5); } ult = f; });
    const g2 = o.createGain(); k.disconnect(); k.connect(g2).connect(lim); g2.gain.setValueAtTime(1, Math.max(0, total - 2.2)); g2.gain.linearRampToValueAtTime(0, total);
  }
  return o.startRendering();
}

/* Saca el video. escala 0,5 = borrador rápido; 1 = final. Devuelve {blob, seg} */
export async function sacar(p, archivos, { logo, musica, escala = 1, avisa = () => {}, senal } = {}) {
  await fuentes(); const t0 = performance.now(), L = { planos: R.planos(p), subs: R.subtitulos(p) }, total = R.duracion(p), fin = total - p.estilo.cierre; if (!L.planos.length) throw new Error("No hay tomas para armar.");
  const W = Math.round(ANCHO * escala / 2) * 2, H = Math.round(ALTO * escala / 2) * 2, c = lienzo(W, H), x = c.getContext("2d", { alpha: false }), base = lienzo(W, H), bx = base.getContext("2d", { alpha: false }); x.imageSmoothingQuality = "high";
  const bps = Math.min(escala < 1 ? 2.2e6 : 8e6, 46 * 8e6 / total - 13e4);                                                      // cabe en los 50 MB del Publicador
  const o = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), vs = new CanvasSource(c, { codec: "avc", bitrate: Math.round(bps), keyFrameInterval: 2 }); o.addVideoTrack(vs, { frameRate: FPS });
  if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, bitrate: 128e3 }))) (await import("./lib/mediabunny-aac-encoder.min.mjs")).registerAacEncoder();
  const as = new AudioBufferSource({ codec: "aac", bitrate: 128e3 }); o.addAudioTrack(as); await o.start(); avisa(0, "Mezclando la voz y la música");
  await as.add(await mezcla(p, archivos, musica, total)); as.close();
  const N = Math.round(total * FPS), esc = W / ANCHO; let n = 0;
  async function pinta(s, q, t) {
    if (senal && senal.aborted) throw new DOMException("Cancelado", "AbortError");
    x.setTransform(1, 0, 0, 1, 0, 0); if (s) { cubrir(x, s, W, H, q.encuadre, q.zoom); s.close(); bx.drawImage(c, 0, 0); } else x.drawImage(base, 0, 0);
    x.setTransform(esc, 0, 0, esc, 0, 0); textos(x, p, L, t, fin); cierre(x, logo, t, fin); await vs.add(n / FPS, 1 / FPS); n++; if (n % 10 === 0) { avisa(n / N, "Armando el video"); await new Promise(r => setTimeout(r)); }
  }
  for (const q of L.planos) {
    const f = await abrir(archivos[q.clip]), ts = []; for (let k = n; k / FPS < q.fin - .001 && k < N; k++) ts.push(f.ini + Math.min(q.a + k / FPS - q.ini, f.dur - .03));
    for await (const s of f.vs.samplesAtTimestamps(ts)) await pinta(s, q, n / FPS);
  }
  while (n < N) await pinta(null, null, n / FPS);
  vs.close(); avisa(1, "Guardando"); await o.finalize();
  return { blob: new Blob([o.target.buffer], { type: "video/mp4" }), seg: (performance.now() - t0) / 1000, total };
}

/* La portada: el cuadro con más luz y detalle entre los primeros, nunca negro. */
export async function portada(p, archivos, logo) {
  const c = lienzo(ANCHO, ALTO), m = lienzo(24, 40), mx = m.getContext("2d", { willReadFrequently: true }), fin = R.duracion(p) - p.estilo.cierre; let mejor = null, v = -1;
  for (const q of R.planos(p).filter(q => q.ini < fin).slice(0, 8)) { const t = (q.ini + q.fin) / 2; await cuadro(p, archivos, logo, t, c, true); mx.drawImage(c, 0, 0, 24, 40); const k = claridad(mx, 24, 40), s = k.luz < 45 ? 0 : k.detalle * 2 + Math.min(k.luz, 150) * .3; if (s > v) { v = s; mejor = t; } }
  await cuadro(p, archivos, logo, mejor, c, true); const x = c.getContext("2d"), g = x.createLinearGradient(0, 640, 0, 1330); g.addColorStop(0, "rgba(13,27,46,0)"); g.addColorStop(.5, "rgba(13,27,46,.66)"); g.addColorStop(1, "rgba(13,27,46,0)"); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = g; x.fillRect(0, 640, ANCHO, 690);
  if (p.gancho) { x.textAlign = "center"; const e = encoger(x, p.gancho, s => "700 " + s + "px 'Cormorant Garamond',Georgia,serif", 118, ANCHO - 160, 3), al = e.tam * 1.04, y = 985 - e.r.length * al / 2; sombra(x, 1); x.fillStyle = CREMA; letras(x, e.r, ANCHO / 2, y + e.tam * .75, al); sombra(x, 0); x.fillStyle = ORO; x.fillRect(ANCHO / 2 - 60, y + e.r.length * al + 24, 120, 5); }
  return new Promise(ok => c.toBlob(ok, "image/jpeg", .92));
}
/* El primer cuadro del archivo ya hecho: que no esté negro. */
export async function primerCuadroClaro(blob) { const f = await abrir(blob), s = await f.vs.getSample(f.ini + .01), c = lienzo(24, 40), x = c.getContext("2d", { willReadFrequently: true }); s.draw(x, 0, 0, 24, 40); s.close(); soltar(blob); return claridad(x, 24, 40).luz > 25; }
