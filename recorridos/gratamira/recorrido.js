// Recorrido de Gratamira. Ejes de los datos: x desde la puerta hacia la ventana, y desde el muro largo hacia la cocina, z hacia arriba.
import * as T from "three";
const $ = i => document.getElementById(i), vista = $("vista"), lienzo = $("lienzo"), foto = $("foto");
const OJO = 1.5, quieto = matchMedia("(prefers-reduced-motion:reduce)").matches;
const PARADAS = [ // id de la cámara, archivo real y dónde se empieza a caminar
  { id: 10, foto: "10.jpg", nombre: "Entrada", frente: [1.0, 1.1] },
  { id: 3, foto: "03.jpg", nombre: "Clóset", frente: [1.9, .9] },
  { id: 106, foto: "v06.jpg", nombre: "Cocina", frente: [2.75, 1.7] },
  { id: 2, foto: "02.jpg", nombre: "Hacia la ventana", frente: [.9, 2.1] },
  { id: 108, foto: "v08.jpg", nombre: "Vista", frente: [5.2, .9] },
  { id: 4, foto: "04.jpg", nombre: "Desde la ventana", frente: [5.6, .8] },
  { id: 7, foto: "07.jpg", nombre: "Lavamanos", frente: [6.0, 2.3] },
  { id: 110, foto: "v10.jpg", nombre: "Baño", frente: [6.0, 2.2] }];
const archivo = i => "fotos/" + PARADAS[i].foto;
let FW = 1240, FH = 830, E, F, cam, pintor, escena, W = 1, H = 1, listo = false, arriba = false;
const yo = { x: .4, y: .43, z: 1.14, ang: .79, cab: 0, rol: 0 }; // ang: 0 mira a la ventana, crece hacia la cocina
let modo = "foto", parada = 0, pan = 0, viaje = null, desvio = 0, guia = null, mezcla = 0; // modo: foto | andar | arriba
const tecla = {}, palo = { x: 0, y: 0 }, vel = { ad: 0, la: 0, gi: 0 };
const PASO = .55, ANDA = .9; let pasos = null; // cada toque avanza un paso corto (m) a paso tranquilo (m/s)

// --- forma ---
function malla(s) {
  const pos = [], uv = [], idx = [];
  for (const q of s) {
    const [a, b, c, d] = q.p, i = pos.length / 3, [u0, v0, u1, v1] = q.uv;
    for (const p of [a, b, c, d]) pos.push(p[1], p[2], -p[0]);
    uv.push(u0, 1 - v0, u1, 1 - v0, u1, 1 - v1, u0, 1 - v1);
    const A = new T.Vector3(b[1] - a[1], b[2] - a[2], a[0] - b[0]), B = new T.Vector3(d[1] - a[1], d[2] - a[2], a[0] - d[0]);
    const n = new T.Vector3(q.k[1], q.k[2], -q.k[0]);
    A.cross(B).dot(n) > 0 ? idx.push(i, i + 1, i + 2, i, i + 2, i + 3) : idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const P3 = (x, y, z) => new T.Vector3(y, z, -x);
function pieza(geo, color, x, y, z, extra = {}) { const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color, ...extra })); m.position.copy(P3(x, y, z)); escena.add(m); return m; }
const caja = (x0, x1, y0, y1, z0, z1, color, extra) => pieza(new T.BoxGeometry(y1 - y0, z1 - z0, x1 - x0), color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, extra);
function banoSencillo() { // dibujo sencillo: no copia los aparatos reales
  escena.add(new T.HemisphereLight(0xffffff, 0xb9aa9c, 2.6)); const s = new T.DirectionalLight(0xffffff, 1); s.position.set(1, 3, 2); escena.add(s);
  const lav = pieza(new T.LatheGeometry([[0, 0], [.08, 0], [.13, .05], [.165, .14], [.15, .14], [.11, .05], [0, .03]].map(a => new T.Vector2(...a)), 28), 0xf3f0f0, 6.42, 2.62, .865, { side: T.DoubleSide }); lav.scale.x = .85;
  caja(6.43, 6.62, 3.02, 3.34, .3, .69, 0xefeded); caja(6.42, 6.62, 3.01, 3.35, .69, .72, 0xf8f6f6); caja(6.3, 6.6, 3.08, 3.28, .0, .34, 0xe9e6e6);
  const taza = pieza(new T.LatheGeometry([[0, 0], [.1, 0], [.11, .18], [.17, .34], [.18, .4], [.185, .43], [.17, .445], [0, .45]].map(a => new T.Vector2(...a)), 32), 0xf4f2f2, 6.22, 3.18, 0); taza.scale.z = 1.3; taza.scale.x = .95;
  const v = { transparent: true, opacity: .16, depthWrite: false }; caja(6.03, 6.32, 3.39, 3.4, .02, 1.9, 0xbfe0d8, v); caja(5.57, 6.03, 3.41, 3.42, .02, 1.9, 0xbfe0d8, v);
}
function tapas() { // desde arriba: remate de los muros y zona sin ver
  const M = E.medidas.alto + .004, liso = new T.MeshBasicMaterial({ color: 0x24344d }), raya = document.createElement("canvas"); raya.width = raya.height = 64;
  const r = raya.getContext("2d"); r.fillStyle = "#f7f3ea"; r.fillRect(0, 0, 64, 64); r.strokeStyle = "#c9a96e"; r.lineWidth = 9; r.beginPath(); for (let k = -64; k < 128; k += 32) { r.moveTo(k, 64); r.lineTo(k + 64, 0); } r.stroke();
  const t = new T.CanvasTexture(raya); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = T.SRGBColorSpace;
  const g = new T.Group(), pon = (x0, x1, y0, y1, mat) => { const m = new T.Mesh(new T.PlaneGeometry(y1 - y0, x1 - x0), mat); m.rotation.x = -Math.PI / 2; m.position.copy(P3((x0 + x1) / 2, (y0 + y1) / 2, M)); g.add(m); };
  pon(4.22, 5.56, 2.36, 3.37, new T.MeshBasicMaterial({ map: t })); const { largo: L, ancho: A } = E.medidas, b = .12;
  for (const q of [[-b, 0, -b, A + b], [L, L + b, -b, 4.04 + b], [0, L, -b, 0], [0, 5.56, A, A + b], [5.44, 5.56, A, 4.04 + b], [5.56, L, 4.04, 4.04 + b], [2.84, 2.96, 2.74, A], [0, .3, 2.59, A], [5.56, 5.72, 2.37, 2.47], [6.33, L, 2.36, 2.47], [6.32, L, 3.37, 4.04]]) pon(...q, liso);
  pon(2.96, 4.22, 2.75, A, new T.MeshBasicMaterial({ color: 0xb7a596 })); g.visible = false; escena.add(g); return g;
}
let gTapas;

// --- cámara ---
const base = new T.Matrix4(), vF = new T.Vector3(), vU = new T.Vector3(), vR = new T.Vector3();
function mirar(c) {
  const cy = Math.cos(c.ang), sy = Math.sin(c.ang), cp = Math.cos(c.cab), sp = Math.sin(c.cab);
  vF.copy(P3(cy * cp, sy * cp, sp)); vR.copy(P3(-sy, cy, 0)); vU.copy(P3(-cy * sp, -sy * sp, cp));
  if (c.rol) { const r = vR.clone(), u = vU.clone(); vR.copy(r).multiplyScalar(Math.cos(c.rol)).addScaledVector(u, Math.sin(c.rol)); vU.copy(u).multiplyScalar(Math.cos(c.rol)).addScaledVector(r, -Math.sin(c.rol)); }
  base.makeBasis(vR, vU, vF.negate()); cam.quaternion.setFromRotationMatrix(base); cam.position.copy(P3(c.x, c.y, c.z));
}
function tomarLente(i) { [F, FW, FH] = E.lentes[PARADAS[i].id]; }
const escala = () => FH > FW && W > H * .7 ? H / FH : Math.max(W / FW, H / FH) // un cuadro vertical en pantalla ancha se ve entero, con el 3D a los lados
, topePan = () => Math.max(0, (FW * escala() - W) / 2);
function campoLibre() { const a = W / H, v = 2 * Math.atan(Math.tan(T.MathUtils.degToRad(30)) / a) * 180 / Math.PI; return Math.min(80, Math.max(62, v)); }
function lente() {
  const mz = viaje && viaje.m1 ? viaje.t : 1, f = lenteViaje2 ? lenteViaje * (1 - mz) + F * escala() * mz : F * escala(), vf = 2 * Math.atan(H / 2 / f) * 180 / Math.PI, k = mezcla; // 1 = lente de la foto
  cam.aspect = W / H; cam.fov = vf * k + campoLibre() * (1 - k);
  if (Math.abs(desvio) > .5) cam.setViewOffset(W, H, desvio, 0, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix();
}
function ponerFoto() { const s = escala(); foto.style.width = FW + "px"; foto.style.transform = `translate(${(W - FW * s) / 2 - pan}px,${(H - FH * s) / 2}px) scale(${s})`; }

// --- por dónde se puede caminar ---
function ajustar(x, y) {
  const Z = [[.32, 4.0, .3, 2.42], [.32, 6.12, .3, 2.08], [5.94, 6.12, 1.9, 2.95]]; let m = null, md = 1e9;
  for (const [a, b, c, d] of Z) { const px = Math.min(b, Math.max(a, x)), py = Math.min(d, Math.max(c, y)), q = (px - x) ** 2 + (py - y) ** 2; if (q < md) { md = q; m = [px, py]; } } return m;
}
const enBano = p => p.y > 2.1 && p.x > 5;
function ruta(a, b) { const r = [[a.x, a.y]]; if (enBano(a) !== enBano(b)) r.push(...(enBano(b) ? [[5.95, 1.75]] : [[6.03, 1.8]])); r.push([b.x, b.y]); return r; }
function avanzar(dx, dy) { [yo.x, yo.y] = ajustar(yo.x + dx, yo.y + dy); }
function darPasos(dt) { // camina hacia donde se tocó y frena al llegar; otro toque alarga el camino sin detenerse
  const p = pasos, ban = enBano(p); let [mx, my] = [p.x, p.y];
  if (ban !== enBano(yo) && (ban ? yo.y < 1.7 || yo.x < 5.9 : yo.y > 1.85)) [mx, my] = ban ? [6, 1.78] : [6.03, 1.78]; // por la puerta del baño
  const l = Math.hypot(mx - yo.x, my - yo.y); p.v = Math.min(p.v + 2.6 * dt, ANDA, Math.sqrt(2 * 1.6 * p.queda) + .02);
  const d = quieto ? Math.min(.04, p.queda) : Math.min(p.v * dt, p.queda), x = yo.x, y = yo.y; if (l > 1e-3) avanzar((mx - x) / l * Math.min(d, l), (my - y) / l * Math.min(d, l));
  p.queda -= d; if (p.queda < .004 || Math.hypot(p.x - yo.x, p.y - yo.y) < .02 || d > 1e-4 && Math.hypot(yo.x - x, yo.y - y) < d * .02) pasos = null;
}
const giro = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
function ir(dest, alLlegar, conFoto) {
  pasos = null;
  const r = ruta(yo, dest), l = r.slice(1).map((p, i) => Math.hypot(p[0] - r[i][0], p[1] - r[i][1])), total = l.reduce((a, b) => a + b, 0);
  viaje = { r, l, total, t: 0, dur: quieto ? .01 : Math.min(4.2, Math.max(.9, total / 1.35, Math.abs(giro(yo.ang, dest.ang)) / 1.1)), de: { ...yo }, a: dest, d0: desvio, m0: mezcla, m1: conFoto ? 1 : 0, alLlegar };
}
function paso(dt) {
  if (viaje) {
    const v = viaje; v.t = Math.min(1, v.t + dt / v.dur); const e = v.t * v.t * (3 - 2 * v.t); let d = e * v.total, i = 0; while (i < v.l.length - 1 && d > v.l[i]) d -= v.l[i++];
    const q = v.l[i] ? Math.min(1, d / v.l[i]) : 1; yo.x = v.r[i][0] + (v.r[i + 1][0] - v.r[i][0]) * q; yo.y = v.r[i][1] + (v.r[i + 1][1] - v.r[i][1]) * q;
    yo.z = v.de.z + (v.a.z - v.de.z) * e; yo.ang = v.de.ang + giro(v.de.ang, v.a.ang) * e; yo.cab = v.de.cab + (v.a.cab - v.de.cab) * e; yo.rol = v.de.rol + ((v.a.rol || 0) - v.de.rol) * e;
    desvio = v.d0 * (1 - e); mezcla = v.m0 + (v.m1 - v.m0) * e; if (v.t >= 1) { viaje = null; v.alLlegar && v.alLlegar(); }
  } else if (modo === "andar") {
    const ad = (tecla.ArrowUp || tecla.w ? 1 : 0) - (tecla.ArrowDown || tecla.s ? 1 : 0) - palo.y, la = (tecla.d ? 1 : 0) - (tecla.a ? 1 : 0), gi = (tecla.ArrowRight ? 1 : 0) - (tecla.ArrowLeft ? 1 : 0) + palo.x;
    const suave = 1 - Math.exp(-dt * (quieto ? 60 : 9)); vel.ad += (ad - vel.ad) * suave; vel.la += (la - vel.la) * suave; vel.gi += (gi - vel.gi) * suave;
    yo.ang += vel.gi * 1.2 * dt; const c = Math.cos(yo.ang), s = Math.sin(yo.ang), v = ANDA * dt;
    if (ad || la) pasos = null; if (pasos) { do darPasos(dt); while (quieto && pasos); }
    else if (Math.abs(vel.ad) + Math.abs(vel.la) > .01) avanzar((c * vel.ad - s * vel.la) * v, (s * vel.ad + c * vel.la) * v);
  }
}

// --- modos ---
function letrero(t, ms = 3200) { const p = $("pista"); p.textContent = t; p.classList.toggle("si", !!t); clearTimeout(letrero.t); if (t) letrero.t = setTimeout(() => p.classList.remove("si"), ms); }
function pintarUI() {
  vista.classList.toggle("encima", modo === "arriba"); vista.classList.toggle("andando", modo === "andar" && matchMedia("(pointer:coarse)").matches);
  $("b-foto").textContent = modo === "foto" ? "Caminar desde aquí" : modo === "arriba" ? "Volver adentro" : "Ver la foto real"; $("b-guia").textContent = guia ? "Parar" : "Recorrido guiado";
  $("donde").textContent = modo === "foto" ? "Foto real: " + PARADAS[parada].nombre : modo === "arriba" ? "Desde arriba" : "Caminando en 3D";
  document.querySelectorAll("#paradas button").forEach((b, i) => b.setAttribute("aria-current", modo === "foto" && i === parada)); foto.alt = modo === "foto" ? "Foto real: " + PARADAS[parada].nombre : "";
}
function mostrarFoto(si) { foto.style.transition = quieto ? "none" : `opacity ${si ? .7 : .5}s`; foto.style.opacity = si ? 1 : 0; }
function aParada(i, sigue) {
  if (!listo) { parada = i; modo = "foto"; pan = 0; foto.src = archivo(i); foto.style.opacity = 1; ponerFoto(); pintarUI(); return; }
  paseo = null; if (arriba) salirArriba(); parada = i; mostrarFoto(false); modo = "viaje"; const fAntes = F * escala(); const c = E.camaras[PARADAS[i].id];
  const im = new Image(); im.src = archivo(i); const lista = im.decode().catch(() => {});
  $("donde").textContent = "Yendo a: " + PARADAS[i].nombre;
  ir({ x: c[0], y: c[1], z: c[2], ang: c[3], cab: c[4], rol: c[5] }, () => { modo = "foto"; pan = 0; lista.then(() => { if (modo !== "foto" || parada !== i) return; foto.src = im.src; tomarLente(i); ponerFoto(); mostrarFoto(true); }); pintarUI(); sigue && sigue(); }, true); lenteViaje = fAntes; tomarLente(i); lenteViaje2 = F * escala();
}
let lenteViaje = 0, lenteViaje2 = 0;
function andar() {
  if (modo !== "foto") return; const f = F * escala(), [x, y] = ajustar(...PARADAS[parada].frente); mostrarFoto(false); modo = "andar"; desvio = pan;
  ir({ x, y, z: OJO, ang: yo.ang + Math.atan(pan / f), cab: -.04, rol: 0 }, null, false); pan = 0; letrero(matchMedia("(pointer:coarse)").matches ? "Cada toque en el piso es un paso. Arrastra para mirar" : "Cada clic en el piso es un paso. Arrastra para mirar o usa las flechas"); pintarUI();
}
function masCerca() { let m = 0, md = 1e9; PARADAS.forEach((p, i) => { const c = E.camaras[p.id], d = Math.hypot(c[0] - yo.x, c[1] - yo.y) + Math.abs(giro(yo.ang, c[3])) * .8; if (d < md) { md = d; m = i; } }); return m; }
function verArriba() { pararGuia(); pasos = null; mostrarFoto(false); viaje = null; if (modo !== "andar") { const [x, y] = ajustar(yo.x, yo.y); Object.assign(yo, { x, y, z: OJO, cab: -.04, rol: 0 }); } desvio = 0; mezcla = 0; arriba = true; modo = "arriba"; gTapas.visible = true; $("sinver").hidden = false; letrero("Toca un punto del piso para bajar ahí"); pintarUI(); }
function salirArriba() { arriba = false; gTapas.visible = false; $("sinver").hidden = true; modo = "andar"; pintarUI(); }
function camaraArriba() {
  const v = 38, a = W / H, k = Math.tan(T.MathUtils.degToRad(v / 2)), largo = 7.3, ancho = 4.8, util = H < 480 ? .4 : .62, vertical = a < 1;
  const alto = vertical ? Math.max(largo / (2 * k * util), ancho / (2 * k * a * .94)) : Math.max(ancho / (2 * k * util), largo / (2 * k * a * .8));
  cam.fov = v; cam.aspect = a; cam.setViewOffset(W, H, 0, H < 480 ? H * .1 : H * .03, W, H); cam.up.set(vertical ? 0 : -1, 0, vertical ? -1 : 0); cam.position.copy(P3(3.3, 1.95, alto + 2.3)); cam.lookAt(P3(3.3, 1.95, 0)); cam.updateProjectionMatrix();
}
function pararGuia() { if (guia) { clearTimeout(guia.t); guia = null; pintarUI(); } }
function guiar(i = 0) {
  if (i >= PARADAS.length) { pararGuia(); letrero("Fin del recorrido. Ahora camina por tu cuenta."); return; } if (!guia) guia = {}; const yaEsta = i === 0 && modo === "foto" && parada === 0;
  const despues = () => { if (!guia) return; pasear(); guia.t = setTimeout(() => guiar(i + 1), 4600); }; yaEsta ? (pintarUI(), despues()) : aParada(i, despues);
}
let paseo = null; function pasear() { const m = topePan(); if (quieto || m < 30) return; paseo = { t: 0, m: m * .85 }; }

// --- gestos ---
const rayo = new T.Raycaster(), marca = { m: null, t: 0 };
function toque(px, py) {
  if (modo === "foto") return; const p = new T.Vector2(px / W * 2 - 1, 1 - py / H * 2); rayo.setFromCamera(p, cam); const golpe = rayo.intersectObjects(escena.children.filter(o => o.userData.solido), false)[0]; if (!golpe) return;
  let x = -golpe.point.z, y = golpe.point.x; if (y < 2.4) y = Math.min(y, 2.05); [x, y] = ajustar(x, y);
  if (arriba) { salirArriba(); Object.assign(yo, { x, y, z: OJO, cab: -.04, ang: x > 3.3 ? 2.6 : .5 }); if (enBano({ x, y })) yo.ang = 1.3; return; }
  const d = Math.hypot(x - yo.x, y - yo.y); if (d < .1) return; const falta = pasos ? pasos.queda : 0, queda = Math.min(d, falta + PASO, PASO * 3);
  pasos = { x, y, queda, v: pasos ? pasos.v : 0 }; marca.m.position.copy(P3(...ajustar(yo.x + (x - yo.x) * queda / d, yo.y + (y - yo.y) * queda / d), .012)); marca.t = 1;
}
let dedo = null;
lienzo.addEventListener("pointerdown", e => { if (dedo) return; pararGuia(); paseo = null; try { lienzo.setPointerCapture(e.pointerId); } catch { } dedo = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, movio: false }; });
lienzo.addEventListener("pointermove", e => {
  if (!dedo || e.pointerId !== dedo.id) return; const dx = e.clientX - dedo.x, dy = e.clientY - dedo.y; dedo.x = e.clientX; dedo.y = e.clientY; if (Math.hypot(e.clientX - dedo.x0, e.clientY - dedo.y0) > 8) dedo.movio = true; if (!dedo.movio) return;
  if (modo === "foto") { const m = topePan(); pan = Math.max(-m, Math.min(m, pan - dx)); if (m < 20 && !viaje && Math.abs(e.clientX - dedo.x0) > 40) andar(); }
  else if (modo === "andar") { const k = T.MathUtils.degToRad(cam.fov) / H; const g = -dx * k * 1.15; yo.ang += g; if (viaje) viaje.a.ang += g, viaje.de.ang += g; yo.cab = Math.max(-1.1, Math.min(.9, yo.cab + dy * k)); if (viaje) viaje.a.cab = viaje.de.cab = yo.cab; }
});
const soltar = e => { if (!dedo || e.pointerId !== dedo.id) return; const d = dedo; dedo = null; if (e.type === "pointerup" && !d.movio) { const r = lienzo.getBoundingClientRect(); toque(e.clientX - r.left, e.clientY - r.top); } };
lienzo.addEventListener("pointerup", soltar); lienzo.addEventListener("pointercancel", soltar);
const pal = $("palanca"); let pid = null; const moverPalo = e => { const r = pal.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 40, y = (e.clientY - r.top - r.height / 2) / 40; const l = Math.hypot(x, y); if (l > 1) x /= l, y /= l; palo.x = Math.abs(x) < .15 ? 0 : x * .75; palo.y = Math.abs(y) < .1 ? 0 : y; pal.firstElementChild.style.transform = `translate(${x * 30}px,${y * 30}px)`; };
pal.addEventListener("pointerdown", e => { pid = e.pointerId; try { pal.setPointerCapture(pid); } catch { } viaje = viaje && modo === "andar" && yo.z > 1.49 ? null : viaje; moverPalo(e); }); pal.addEventListener("pointermove", e => e.pointerId === pid && moverPalo(e));
for (const t of ["pointerup", "pointercancel"]) pal.addEventListener(t, e => { if (e.pointerId !== pid) return; pid = null; palo.x = palo.y = 0; pal.firstElementChild.style.transform = ""; });
const CAMINA = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"];
addEventListener("keydown", e => { if (e.key === "Escape" && !$("info").hidden) return cerrarInfo(); const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (!CAMINA.includes(k) || !$("info").hidden || !listo || e.ctrlKey || e.metaKey) return; e.preventDefault(); tecla[k] = true; pararGuia(); entrar(); if (modo === "foto") andar(); });
addEventListener("keyup", e => { delete tecla[e.key.length === 1 ? e.key.toLowerCase() : e.key]; }); addEventListener("blur", () => { for (const k in tecla) delete tecla[k]; });

// --- plano ---
function svgPlano(grande) {
  const L = E.medidas.largo, A = E.medidas.ancho, caja = (x0, x1, y0, y1, f, ex = "") => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${f}" ${ex}/>`, txt = (x, y, t, s = .2, ex = "") => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#0D1B2E" font-family="Inter,sans-serif" ${ex}>${t}</text>`;
  let s = `<svg viewBox="${grande ? "-.75 -.65 7.7 5.05" : "-.2 -.2 7.1 4.6"}" role="img" aria-label="Plano aproximado del apartaestudio"><defs><pattern id="ry${+grande}" width=".2" height=".2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".2" height=".2" fill="#f7f3ea"/><rect width=".07" height=".2" fill="#c9a96e"/></pattern></defs>`;
  s += `<path d="M-.12 -.12H${L + .12}V4.16H5.44V${A + .12}H-.12Z" fill="#0D1B2E"/>` + caja(0, L, 0, 2.37, "#fff") + caja(0, 4.21, 2.3, A, "#fff") + caja(5.56, L, 2.47, 4.04, "#ece4da") + caja(5.72, 6.33, 2.36, 2.48, "#fff") + caja(4.21, 5.56, 2.37, A, `url(#ry${+grande})`) + caja(2.96, 4.22, 2.75, A, "#cdb9a8") + caja(2.84, 2.96, 2.74, A, "#0D1B2E") + caja(.3, 2.18, 2.73, A, "#3b3b40") + caja(0, .3, 2.59, A, "#0D1B2E") + caja(L, L + .12, .74, 2.33, "#8fc1d8") + caja(-.12, 0, 1.69, 2.55, "#c9a96e") + caja(6.32, L, 3.37, 4.04, "#0D1B2E") + caja(6.2, L, 2.47, 2.73, "#b9b3ad") + `<ellipse cx="6.22" cy="3.18" rx=".24" ry=".17" fill="#fff" stroke="#777" stroke-width=".02"/>`;
  if (grande) s += txt(2.6, 1.3, "Estar, comer y dormir", .34) + txt(1.2, 3.13, "Cocina", .3, 'style="fill:#fff"') + txt(3.57, 3.13, "Clóset", .28) + txt(5.97, 3.75, "Baño", .28) + txt(3.3, -.28, "cerca de 6,6 m", .32) + txt(-.3, 1.6, "cerca de 3,4 m", .32, 'transform="rotate(-90 -.3 1.6)"') + txt(5.9, 1.65, "Ventana", .28) + txt(.7, 2.25, "Entrada", .28) + `<text x="4.7" y="3.85" font-size=".28" text-anchor="middle" fill="#0D1B2E" font-family="Inter,sans-serif">Sin ver</text>`;
  else s += `<g class="yo"><path d="M0 0L.95 -.55A1.1 1.1 0 0 1 .95 .55Z" fill="#c9a96e" opacity=".75"/><circle r=".2" fill="#b3261e" stroke="#fff" stroke-width=".06"/></g>`; return s + "</svg>";
}
let quien; const cerrarInfo = () => { $("info").hidden = true; quien && quien.focus(); };

// --- arranque ---
function medir() { W = vista.clientWidth || 1; H = vista.clientHeight || 1; if (pintor) { pintor.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); pintor.setSize(W, H, false); } pan = Math.max(-topePan(), Math.min(topePan(), pan)); ponerFoto(); }
function entrar() { vista.classList.remove("inicio"); $("entrada").classList.add("fuera"); $("entrada").inert = true; }
let antes = 0;
function cuadro(t) {
  requestAnimationFrame(cuadro); const dt = Math.min(.05, (t - antes) / 1000 || 0); antes = t;
  if (paseo && modo === "foto") { paseo.t += dt; pan = Math.sin(Math.min(1, paseo.t / 4.4) * Math.PI * 1.5) * paseo.m * -1; if (paseo.t > 4.4) paseo = null; }
  paso(dt); if (arriba) camaraArriba(); else { if (modo === "foto") { pan = Math.max(-topePan(), Math.min(topePan(), pan)); desvio = pan; mezcla = 1; ponerFoto(); } cam.up.set(0, 1, 0); lente(); mirar(yo); }
  if (marca.t > 0) { marca.t = Math.max(0, marca.t - dt * .8); marca.m.material.opacity = marca.t; }
  marca.m.visible = marca.t > 0; punto.setAttribute("transform", `translate(${yo.x} ${yo.y}) rotate(${yo.ang * 180 / Math.PI})`);
  if (arriba) { const v = P3(4.88, 2.87, 2.33).project(cam), s = $("sinver").style; s.left = (v.x + 1) * W / 2 + "px"; s.top = (1 - v.y) * H / 2 + "px"; }
  if (modo !== "foto" || +getComputedStyle(foto).opacity < 1 || paseo || dedo) pintor.render(escena, cam);
}
let punto;
async function iniciar() {
  vista.classList.add("inicio"); medir(); pan = -topePan(); ponerFoto(); foto.src = archivo(0); foto.style.opacity = 1; new ResizeObserver(medir).observe(vista);
  $("paradas").innerHTML = PARADAS.map((p, i) => `<button data-i="${i}">${p.nombre}</button>`).join("");
  $("paradas").onclick = e => { const b = e.target.closest("button"); if (b) { pararGuia(); paseo = null; aParada(+b.dataset.i); } };
  $("b-foto").onclick = () => { pararGuia(); paseo = null; modo === "foto" ? andar() : modo === "arriba" ? salirArriba() : modo === "andar" && aParada(masCerca()); };
  $("b-guia").onclick = () => { if (guia) { pararGuia(); paseo = null; } else guiar(0); }; $("mini").onclick = () => arriba ? salirArriba() : listo && verArriba();
  $("e-guia").onclick = () => { entrar(); guiar(0); }; $("e-caminar").onclick = () => { entrar(); andar(); };
  $("b-info").onclick = () => { quien = document.activeElement; pararGuia(); $("info").hidden = false; $("x-info").focus(); }; $("x-info").onclick = cerrarInfo; $("info").onclick = e => e.target === $("info") && cerrarInfo();
  E = await (await fetch("espacio.json")).json(); tomarLente(0); $("mini").innerHTML = svgPlano(false); $("plano").innerHTML = svgPlano(true); punto = document.querySelector("#mini .yo");
  const c = E.camaras[10]; Object.assign(yo, { x: c[0], y: c[1], z: c[2], ang: c[3], cab: c[4], rol: c[5] });
  pintor = new T.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" }); escena = new T.Scene(); escena.background = new T.Color(0x0d1b2e); cam = new T.PerspectiveCamera(60, 1, .05, 60);
  const img = new Image(); img.src = "superficies.jpg"; await img.decode(); let tex = new T.Texture(img); tex.needsUpdate = true; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, pintor.capabilities.getMaxAnisotropy());
  pintor.initTexture(tex); const gl = pintor.getContext(); // algunos equipos fallan al subir la imagen: se intenta otra vez con una copia
  if (gl.getError() !== gl.NO_ERROR) { const copia = document.createElement("canvas"); copia.width = img.naturalWidth; copia.height = img.naturalHeight; copia.getContext("2d").drawImage(img, 0, 0); const t2 = new T.CanvasTexture(copia); t2.colorSpace = tex.colorSpace; t2.anisotropy = tex.anisotropy; tex.dispose(); tex = t2; pintor.initTexture(tex); if (gl.getError() !== gl.NO_ERROR) throw Error("sin textura"); }
  const ip = new Image(); ip.src = "piso.jpg"; await ip.decode(); const tp = new T.Texture(ip); tp.needsUpdate = true; tp.colorSpace = T.SRGBColorSpace; tp.anisotropy = tex.anisotropy; pintor.initTexture(tp);
  const { largo: LA, ancho: AN } = E.medidas, suelo = new T.Mesh(malla([{ p: [[0, 0, 0], [LA, 0, 0], [LA, AN, 0], [0, AN, 0]], k: [0, 0, 1], uv: [0, 0, 1, 1] }]), new T.MeshBasicMaterial({ map: tp })); suelo.userData.solido = true; escena.add(suelo);
  const cuerpo = new T.Mesh(malla(E.superficies), new T.MeshBasicMaterial({ map: tex })); cuerpo.userData.solido = true; escena.add(cuerpo); banoSencillo(); gTapas = tapas();
  marca.m = new T.Mesh(new T.RingGeometry(.1, .15, 32), new T.MeshBasicMaterial({ color: 0xc9a96e, transparent: true })); marca.m.rotation.x = -Math.PI / 2; escena.add(marca.m);
  medir(); listo = true; mezcla = 1; pintarUI(); for (const [i, t] of [["e-guia", "Ver el recorrido guiado"], ["e-caminar", "Caminar por mi cuenta"]]) { $(i).disabled = false; $(i).textContent = t; } requestAnimationFrame(cuadro);
  if (new URLSearchParams(location.search).has("prueba")) globalThis.recorrido = { mirar: () => 0, yo, estado: () => ({ modo, parada, viaje: !!viaje, pasos: pasos && { ...pasos }, guia: !!guia, pan, arriba }), aParada, andar, verArriba, ajustar, foto, cam, T };
}
iniciar().catch(e => { console.error(e); entrar(); $("error").hidden = false; $("mini").hidden = true; $("b-foto").hidden = true; $("b-guia").hidden = true; medir(); pintarUI(); });
