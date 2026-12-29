/* LoMaz Home — Editor de Reels: pasa la voz a texto dentro del celular o el computador (nada se envía).
   Modelo: Whisper base (OpenAI, licencia MIT), reducido a 80 MB. Se baja una vez y queda guardado.
   Entra {frases:[Float32Array a 16 kHz]} y salen {texto,i} una por una. */
const BASE = new URL("./voz/", self.location.href);
const SOT = 50258, ES = 50262, TRANS = 50359, NOTS = 50363, EOT = 50257;
const COLA = 16000 * 8;       // silencio al final: con menos, Whisper repite la frase
let ort, enc, dec, tokens;

async function bajar(nombre, avisa) {
  const u = new URL(nombre, BASE).href; let c = null;
  try { c = await caches.open("lomaz-voz-1"); const r = await c.match(u); if (r) { const b = new Uint8Array(await r.arrayBuffer()); avisa(b.length); return b; } } catch (e) {}
  const r = await fetch(u); if (!r.ok) throw new Error("No se pudo bajar la voz a texto (" + r.status + ")");
  const l = r.body.getReader(), ps = []; let n = 0;
  for (;;) { const { done, value } = await l.read(); if (done) break; ps.push(value); n += value.length; avisa(value.length); }
  const b = new Uint8Array(n); let i = 0; for (const p of ps) { b.set(p, i); i += p.length; }
  try { if (c) await c.put(u, new Response(b)); } catch (e) {}
  return b;
}
function unir(ps) { const b = new Uint8Array(ps.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of ps) { b.set(p, i); i += p.length; } return b; }

async function preparar(avisa) {
  if (dec) return;
  const lista = await (await fetch(new URL("voz.json", BASE))).json();
  let va = 0; const suma = n => { va += n; avisa({ bajando: Math.min(1, va / lista.total) }); };
  ort = await import(new URL("ort.wasm.min.mjs", BASE).href);
  ort.env.wasm.wasmPaths = { mjs: new URL("ort-wasm-simd-threaded.mjs", BASE).href };
  ort.env.wasm.wasmBinary = unir(await Promise.all(lista.wasm.map(p => bajar(p, suma))));
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  tokens = new TextDecoder().decode(await bajar(lista.tokens, suma)).split("\n").filter(Boolean).map(l => l.split(" ")[0]);
  const op = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  enc = await ort.InferenceSession.create(unir(await Promise.all(lista.oir.map(p => bajar(p, suma)))), op);
  dec = await ort.InferenceSession.create(unir(await Promise.all(lista.escribir.map(p => bajar(p, suma)))), op);
}

/* Espectrograma de Whisper: ventana de 400, paso de 160, 80 bandas. */
let F;
function filtros() {
  const hz = m => m >= 15 ? 1000 * Math.exp((m - 15) * Math.log(6.4) / 27) : m * 200 / 3, mel = f => f >= 1000 ? 15 + 27 * Math.log(f / 1000) / Math.log(6.4) : f * 3 / 200;
  const p = Array.from({ length: 82 }, (_, i) => hz(mel(8000) * i / 81)), r = [];
  for (let b = 0; b < 80; b++) { const w = new Float32Array(201), n = 2 / (p[b + 2] - p[b]); for (let k = 0; k < 201; k++) { const f = k * 40; w[k] = n * Math.max(0, Math.min((f - p[b]) / (p[b + 1] - p[b]), (p[b + 2] - f) / (p[b + 2] - p[b + 1]))); } r.push(w); }
  const c = new Float32Array(400), s = new Float32Array(400), v = new Float32Array(400);
  for (let i = 0; i < 400; i++) { c[i] = Math.cos(2 * Math.PI * i / 400); s[i] = Math.sin(2 * Math.PI * i / 400); v[i] = .5 - .5 * c[i]; }
  return { r, c, s, v };
}
export function espectro(x) {
  F = F || filtros(); const cola = COLA, n = Math.min(3000, Math.floor((x.length + cola) / 160)), m = new Float32Array(80 * n), y = new Float32Array(400), P = new Float32Array(201); let mx = -9;
  const q = i => { if (i < 0) i = -i; return i < x.length ? x[i] : 0; };
  for (let t = 0; t < n; t++) {
    let hay = 0; for (let i = 0; i < 400; i++) { y[i] = q(t * 160 - 200 + i) * F.v[i]; if (y[i]) hay = 1; }
    for (let k = 0; k < 201; k++) { let a = 0, b = 0; if (hay) for (let i = 0, j = 0; i < 400; i++) { a += y[i] * F.c[j]; b += y[i] * F.s[j]; j += k; if (j >= 400) j -= 400; } P[k] = a * a + b * b; }
    for (let b = 0; b < 80; b++) { let s = 0; const w = F.r[b]; for (let k = 0; k < 201; k++) s += w[k] * P[k]; s = Math.log10(Math.max(s, 1e-10)); m[b * n + t] = s; if (s > mx) mx = s; }
  }
  for (let i = 0; i < m.length; i++) m[i] = (Math.max(m[i], mx - 8) + 4) / 4;
  return { m, n };
}
/* Quita la frase repetida: compara el comienzo del texto con lo que sigue. */
export function sinEco(t) {
  const p = t.split(/\s+/), l = p.map(x => x.toLowerCase().replace(/[^a-záéíóúüñ0-9]/g, ""));
  for (let k = 3; k <= p.length - 3; k++) { let i = 0; while (k + i < p.length && i < k && l[i] === l[k + i]) i++; if (i >= Math.min(k, p.length - k) - 1 && i >= 3) return p.slice(0, k).join(" "); }
  return t;
}
async function escribir(x) {
  const T = ort.Tensor, { m, n } = espectro(x), e = await enc.run({ mel: new T("float32", m, [1, 80, n]) });
  let k = new T("float32", new Float32Array(6 * 448 * 512), [6, 1, 448, 512]), v = new T("float32", new Float32Array(6 * 448 * 512), [6, 1, 448, 512]);
  let tk = [SOT, ES, TRANS, NOTS], off = 0; const sale = [], tope = Math.min(200, Math.ceil(x.length / 16000 * 9) + 12);
  while (sale.length < tope) {
    const r = await dec.run({ tokens: new T("int64", BigInt64Array.from(tk.map(BigInt)), [1, tk.length]), in_n_layer_self_k_cache: k, in_n_layer_self_v_cache: v, n_layer_cross_k: e.n_layer_cross_k, n_layer_cross_v: e.n_layer_cross_v, offset: new T("int64", BigInt64Array.from([BigInt(off)]), [1]) });
    const l = r.logits.data, V = 51865, d = (tk.length - 1) * V; let bi = EOT, bv = -1e9;
    for (let i = 0; i <= EOT; i++) if (l[d + i] > bv && !(sale.length === 0 && (i === 220 || i === EOT))) { bv = l[d + i]; bi = i; }
    if (bi === EOT) break;
    off += tk.length; tk = [bi]; sale.push(bi); k = r.out_n_layer_self_k_cache; v = r.out_n_layer_self_v_cache;
  }
  return sinEco(new TextDecoder().decode(unir(sale.map(i => Uint8Array.from(atob(tokens[i]), c => c.charCodeAt(0))))).trim());
}
self.onmessage = async ev => {
  const { id, frases } = ev.data;
  try { await preparar(a => self.postMessage({ id, ...a })); for (let i = 0; i < frases.length; i++) self.postMessage({ id, i, texto: await escribir(frases[i]) }); self.postMessage({ id, listo: true }); }
  catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};
