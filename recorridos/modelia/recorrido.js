// Recorrido de Modelia. Ejes de los datos: x desde la puerta hacia la ventana, y desde el muro de la cocina, z hacia arriba.
import * as T from "three";
import { hacerCasa } from "./casa.js";
const $ = i => document.getElementById(i), vista = $("vista"), lienzo = $("lienzo"), foto = $("foto");
const OJO = 1.5, quieto = matchMedia("(prefers-reduced-motion:reduce)").matches;
const PARADAS = [ // id de la cámara, archivo real y dónde se empieza a caminar
  { id: 5, foto: "05.jpg", nombre: "Cocina", frente: [.62, 1.3] },
  { id: 7, foto: "07.jpg", nombre: "Mesón y entrada", frente: [3.2, 1.2] },
  { id: 3, foto: "03.jpg", nombre: "Baño", frente: [2.6, 2.05] },
  { id: 6, foto: "06.jpg", nombre: "Espacio de la nevera", frente: [4.0, 2.6] },
  { id: 1, foto: "01.jpg", nombre: "Escritorio y mueble", frente: [4.2, 2.6] },
  { id: 2, foto: "02.jpg", nombre: "Hacia la ventana", frente: [3.6, 1.4] },
  { id: 8, foto: "08.jpg", nombre: "Pared de listones", frente: [7.95, 1.0] },
  { id: 4, foto: "04.jpg", nombre: "Desde la ventana", frente: [8.0, 2.2] }];
const archivo = i => "fotos/" + PARADAS[i].foto;
let FW = 1464, FH = 823, E, F, cam, pintor, escena, W = 1, H = 1, listo = false, arriba = false;
const yo = { x: .6, y: 1.3, z: 1.35, ang: -.98, cab: 0, rol: 0 }; // ang: 0 mira a la ventana, crece hacia la cocina
let modo = "foto", parada = 0, pan = 0, viaje = null, desvio = 0, guia = null, mezcla = 0; // modo: foto | andar | arriba
const tecla = {}, palo = { x: 0, y: 0 }, vel = { ad: 0, la: 0, gi: 0 };
const PASO = .55, ANDA = .9; let pasos = null; // cada toque avanza un paso corto (m) a paso tranquilo (m/s)

// --- forma ---
const P3 = (x, y, z) => new T.Vector3(y, z, -x);
function tapas() { // desde arriba: remate de los muros y zona sin ver
  const M = E.medidas.alto + .004, liso = new T.MeshBasicMaterial({ color: 0x24344d, toneMapped: false }), raya = document.createElement("canvas"); raya.width = raya.height = 64;
  const r = raya.getContext("2d"); r.fillStyle = "#f7f3ea"; r.fillRect(0, 0, 64, 64); r.strokeStyle = "#c9a96e"; r.lineWidth = 9; r.beginPath(); for (let k = -64; k < 128; k += 32) { r.moveTo(k, 64); r.lineTo(k + 64, 0); } r.stroke();
  const t = new T.CanvasTexture(raya); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = T.SRGBColorSpace;
  const g = new T.Group(), pon = (x0, x1, y0, y1, mat) => { const m = new T.Mesh(new T.PlaneGeometry(y1 - y0, x1 - x0), mat); m.rotation.x = -Math.PI / 2; m.position.copy(P3((x0 + x1) / 2, (y0 + y1) / 2, M)); g.add(m); };
  const { largo: L, ancho: A } = E.medidas, b = .12, M2 = new T.MeshBasicMaterial({ map: t, toneMapped: false }), madera = new T.MeshBasicMaterial({ color: 0xc3aa8c, toneMapped: false });
  pon(1.05, 2.02, 1.747, A, M2); pon(0, 1.05, 2.45, A, M2); // la ducha y lo que hay detrás del hueco de la lavadora
  for (const q of [[-b, 0, -b, A + b], [L, L + b, -b, A + b], [0, L, -b, 0], [0, L, A, A + b], [.945, 2.027, 1.637, 1.747], [2.731, 3.551, 1.637, 1.747], [3.506, 3.551, 1.747, A], [.945, 1.05, 1.747, 2.45], [0, 1.05, 2.45, 2.5]]) pon(...q, liso);
  for (const q of [[3.35, 4.58, 0, .584], [5.603, L, 0, .568]]) pon(...q, madera); g.visible = false; escena.add(g); return g;
}
let gTapas, casa;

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
  const Z = [[.3, 3.4, .88, 1.36], [.3, .78, .32, 1.36], [.3, .66, .88, 2.12], [3.3, 8.1, .86, 1.36], [3.86, 8.1, .86, 2.3], [3.86, 5.72, .86, 2.7], [2.42, 2.56, 1.3, 2.25], [2.44, 2.8, 1.98, 2.28]]; let m = null, md = 1e9;
  for (const [a, b, c, d] of Z) { const px = Math.min(b, Math.max(a, x)), py = Math.min(d, Math.max(c, y)), q = (px - x) ** 2 + (py - y) ** 2; if (q < md) { md = q; m = [px, py]; } } return m;
}
const zonaDe = p => p.y > 1.5 && p.x > 2 && p.x < 3.5 ? "b" : p.y > 1.4 && p.x < .95 ? "n" : p.x > 3.5 && p.y > 1.4 ? "a" : "c", enBano = p => zonaDe(p) === "b"; // baño, hueco de la lavadora, alcoba, corredor
const SAL = { b: [[2.5, 1.95], [2.5, 1.2]], n: [[.5, 1.2]], a: [[3.95, 1.25]], c: [] }; // por dónde se sale de cada zona
function ruta(a, b) { const r = [[a.x, a.y]], p = zonaDe(a), q = zonaDe(b); if (p !== q && !(p + q === "ac" && b.x > 3.8) && !(p + q === "ca" && a.x > 3.8)) r.push(...SAL[p], ...SAL[q].slice().reverse()); else if (p === q && p === "a" && Math.abs(a.x - b.x) > 1.5 && Math.max(a.y, b.y) > 2.35) r.push([5.7, 2.1]); r.push([b.x, b.y]); return r; }
function siguiente(p) { // próximo punto del camino que todavía no se ha pasado
  const r = ruta(yo, p); for (let i = r.length - 2; i > 0; i--) { const [ax, ay] = r[i], [bx, by] = r[i + 1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1e-9, t = Math.min(1, Math.max(0, ((yo.x - ax) * dx + (yo.y - ay) * dy) / l)); if (Math.hypot(ax + dx * t - yo.x, ay + dy * t - yo.y) < .05) return r[i + 1]; } return r[1];
}
function avanzar(dx, dy) { [yo.x, yo.y] = ajustar(yo.x + dx, yo.y + dy); }
function darPasos(dt) { // camina hacia donde se tocó y frena al llegar; otro toque alarga el camino sin detenerse
  const p = pasos, [mx, my] = siguiente(p);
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
function verArriba() { pararGuia(); pasos = null; mostrarFoto(false); viaje = null; if (modo !== "andar") { const [x, y] = ajustar(yo.x, yo.y); Object.assign(yo, { x, y, z: OJO, cab: -.04, rol: 0 }); } desvio = 0; mezcla = 0; arriba = true; modo = "arriba"; gTapas.visible = true; casa.partes.vista.visible = false; $("sinver").hidden = false; letrero("Toca un punto del piso para bajar ahí"); pintarUI(); }
function salirArriba() { arriba = false; gTapas.visible = false; casa.partes.vista.visible = true; $("sinver").hidden = true; modo = "andar"; pintarUI(); }
function camaraArriba() {
  const v = 38, a = W / H, k = Math.tan(T.MathUtils.degToRad(v / 2)), largo = 9.2, ancho = 3.9, util = H < 480 ? .4 : .62, vertical = a < 1;
  const alto = vertical ? Math.max(largo / (2 * k * util), ancho / (2 * k * a * .94)) : Math.max(ancho / (2 * k * util), largo / (2 * k * a * .8));
  cam.fov = v; cam.aspect = a; cam.setViewOffset(W, H, 0, H < 480 ? H * .1 : H * .03, W, H); cam.up.set(vertical ? 0 : -1, 0, vertical ? -1 : 0); cam.position.copy(P3(4.23, 1.5, alto + 2.4)); cam.lookAt(P3(4.23, 1.5, 0)); cam.updateProjectionMatrix();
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
  if (modo === "foto") return; const p = new T.Vector2(px / W * 2 - 1, 1 - py / H * 2); rayo.setFromCamera(p, cam); const golpe = rayo.intersectObjects(casa.casa.children.filter(o => o.userData.solido), false)[0]; if (!golpe) return;
  let x = -golpe.point.z, y = golpe.point.x; [x, y] = ajustar(x, y);
  if (arriba) { salirArriba(); Object.assign(yo, { x, y, z: OJO, cab: -.04, ang: x > 6 ? 3 : 0 }); if (enBano({ x, y })) yo.ang = .7; return; }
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
  let s = `<svg viewBox="${grande ? "-.85 -.75 9.6 4.35" : "-.25 -.25 8.96 3.5"}" role="img" aria-label="Plano aproximado del apartaestudio"><defs><pattern id="ry${+grande}" width=".2" height=".2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".2" height=".2" fill="#f7f3ea"/><rect width=".07" height=".2" fill="#c9a96e"/></pattern></defs>`;
  s += caja(-.12, L + .12, -.12, A + .12, "#0D1B2E") + caja(0, L, 0, A, "#fff") + caja(0, 3.551, 1.637, A, "#0D1B2E") + caja(0, .945, 1.6, 2.45, "#eef0f0") + caja(2.02, 3.506, 1.747, 2.99, "#dfe0e2") + caja(2.06, 2.7, 1.62, 1.76, "#fff") + caja(0, 1.05, 2.55, 2.99, `url(#ry${+grande})`) + caja(1.05, 2.02, 1.747, 2.99, `url(#ry${+grande})`) + caja(1.078, 3.35, 0, .591, "#e9e6df", 'stroke="#8a8378" stroke-width=".03"') + caja(3.35, 4.58, 0, .584, "#cbb294") + caja(4.58, 5.603, 0, .56, "#e2d2bd") + caja(5.603, L, 0, .568, "#cbb294") + caja(5.584, L, 2.95, A, "#b39a7c") + caja(6.02, 6.462, 2.58, 2.95, "#e2d2bd") + caja(7.985, 8.425, 2.58, 2.95, "#e2d2bd") + caja(L, L + .12, 1.122, 2.985, "#8fc1d8") + caja(-.12, 0, .02, .858, "#c9a96e") + caja(3.05, 3.506, 1.747, 2.42, "#fff", 'stroke="#777" stroke-width=".02"') + caja(2.335, 2.805, .215, .49, "#b9bcbf") + `<ellipse cx="3.12" cy="2.71" rx=".24" ry=".18" fill="#fff" stroke="#777" stroke-width=".02"/>`;
  if (grande) s += txt(2.2, 1.2, "Cocina", .3) + txt(5.9, 1.75, "Estar y dormir", .34) + txt(2.55, 2.55, "Baño", .26) + txt(1.53, 2.45, "Sin ver", .24) + txt(.47, 2.12, "Lavadora", .2) + txt(3.96, .37, "Nevera", .2) + txt(5.09, .36, "Escritorio", .2) + txt(7.05, .36, "Mueble y clóset", .22) + txt(4.23, -.3, "cerca de 8,5 m", .32) + txt(-.35, 1.5, "cerca de 3 m", .32, 'transform="rotate(-90 -.35 1.5)"') + txt(7.75, 2.1, "Ventana", .26) + txt(.55, .5, "Entrada", .22);
  else s += `<g class="yo"><path d="M0 0L.95 -.55A1.1 1.1 0 0 1 .95 .55Z" fill="#c9a96e" opacity=".75"/><circle r=".2" fill="#b3261e" stroke="#fff" stroke-width=".06"/></g>`; return s + "</svg>";
}
let quien; const cerrarInfo = () => { $("info").hidden = true; quien && quien.focus(); };

// --- arranque ---
function medir() { W = vista.clientWidth || 1; H = vista.clientHeight || 1; if (pintor) { pintor.setPixelRatio(Math.min(devicePixelRatio || 1, nitidez)); pintor.setSize(W, H, false); visto = ""; } pan = Math.max(-topePan(), Math.min(topePan(), pan)); ponerFoto(); }
function entrar() { vista.classList.remove("inicio"); $("entrada").classList.add("fuera"); $("entrada").inert = true; }
let antes = 0, nitidez = 2, visto = "", lentos = 0, cuadros = 0;
function vigilar(ms) { // si el celular se queda corto, baja un poco la nitidez para que siga fluido
  if (document.hidden || ms > 400) return; cuadros++; lentos += ms > 30 ? 1 : 0; if (cuadros < 45) return;
  if (lentos > 24 && nitidez > 1) { nitidez = Math.max(1, Math.min(nitidez, devicePixelRatio || 1) - .35); medir(); } cuadros = lentos = 0;
}
function cuadro(t) {
  requestAnimationFrame(cuadro); const ms = t - antes || 0, dt = Math.min(.05, ms / 1000); antes = t;
  if (paseo && modo === "foto") { paseo.t += dt; pan = Math.sin(Math.min(1, paseo.t / 4.4) * Math.PI * 1.5) * paseo.m * -1; if (paseo.t > 4.4) paseo = null; }
  paso(dt); if (arriba) camaraArriba(); else { if (modo === "foto") { pan = Math.max(-topePan(), Math.min(topePan(), pan)); desvio = pan; mezcla = 1; ponerFoto(); } cam.up.set(0, 1, 0); lente(); mirar(yo); }
  if (marca.t > 0) { marca.t = Math.max(0, marca.t - dt * .8); marca.m.material.opacity = marca.t; }
  marca.m.visible = marca.t > 0; punto.setAttribute("transform", `translate(${yo.x} ${yo.y}) rotate(${yo.ang * 180 / Math.PI})`);
  if (arriba) { const v = P3(1.53, 2.37, 2.446).project(cam), s = $("sinver").style; s.left = (v.x + 1) * W / 2 + "px"; s.top = (1 - v.y) * H / 2 + "px"; }
  const ahora = [yo.x, yo.y, yo.z, yo.ang, yo.cab, yo.rol, cam.fov, desvio, arriba, gTapas.visible, W, H, nitidez, marca.t].join(); // si nada cambió, no se vuelve a dibujar
  if (ahora !== visto && (modo !== "foto" || +getComputedStyle(foto).opacity < 1 || paseo || dedo || !visto)) { if (visto) vigilar(ms); visto = ahora; pintor.render(escena, cam); }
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
  const c = E.camaras[PARADAS[0].id]; Object.assign(yo, { x: c[0], y: c[1], z: c[2], ang: c[3], cab: c[4], rol: c[5] });
  pintor = new T.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" }); escena = new T.Scene(); escena.background = new T.Color(0x0d1b2e); cam = new T.PerspectiveCamera(60, 1, .05, 60);
  pintor.toneMapping = T.CustomToneMapping; casa = await hacerCasa(pintor, escena, matchMedia("(pointer:coarse)").matches); gTapas = tapas();
  marca.m = new T.Mesh(new T.RingGeometry(.1, .15, 32), new T.MeshBasicMaterial({ color: 0xc9a96e, transparent: true, toneMapped: false })); marca.m.rotation.x = -Math.PI / 2; escena.add(marca.m);
  medir(); lente(); mirar(yo); await pintor.compileAsync(escena, cam); listo = true; mezcla = 1; pintarUI(); for (const [i, t] of [["e-guia", "Ver el recorrido guiado"], ["e-caminar", "Caminar por mi cuenta"]]) { $(i).disabled = false; $(i).textContent = t; } requestAnimationFrame(cuadro);
  if (new URLSearchParams(location.search).has("prueba")) globalThis.recorrido = { mirar: () => 0, yo, estado: () => ({ modo, parada, viaje: !!viaje, pasos: pasos && { ...pasos }, guia: !!guia, pan, arriba }), aParada, andar, verArriba, ajustar, foto, cam, T };
}
iniciar().catch(e => { console.error(e); entrar(); $("error").hidden = false; $("mini").hidden = true; $("b-foto").hidden = true; $("b-guia").hidden = true; medir(); pintarUI(); });
