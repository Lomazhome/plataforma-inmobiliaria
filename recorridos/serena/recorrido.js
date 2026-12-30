// Recorrido del apartaestudio de Serena del Mar. Ejes: x desde la puerta hacia la terraza, y desde el muro largo hacia la alcoba, z hacia arriba.
import * as T from "three";
import { hacerCasa } from "./casa.js";
import { ANDA, ajustar, ruta, largo, enRuta, tocar, andarPasos, mover } from "./camina.js";
const $ = i => document.getElementById(i), vista = $("vista"), lienzo = $("lienzo"), OJO = 1.5, PI = Math.PI;
const quieto = matchMedia("(prefers-reduced-motion:reduce)").matches, tactil = matchMedia("(pointer:coarse)").matches;
const PARADAS = [ // dónde se para uno, hacia dónde mira (ang 0 es hacia la terraza, crece hacia la alcoba) y la foto real de ese lado
  { nombre: "Entrada", x: .42, y: .48, ang: .42, cab: -.08, foto: "18" }, { nombre: "Ropas", x: 1.3, y: .76, ang: -1.72, cab: -.16, foto: "15" }, { nombre: "Cocina", x: 2.6, y: 1.55, ang: 2.85, cab: -.14, foto: "13" }, { nombre: "Mesón y estufa", x: 1.1, y: 1.72, ang: 1.62, cab: -.3 },
  { nombre: "Comedor", x: 3.0, y: 1.92, ang: -.4, cab: -.2, foto: "08" }, { nombre: "Sala", x: 3.3, y: 2.3, ang: 1.08, cab: -.1, foto: "12" }, { nombre: "Vista al jardín", x: 5.6, y: 1.9, ang: 0, cab: -.12, foto: "09" }, { nombre: "Desde la ventana", x: 5.85, y: 3.7, ang: -2.72, cab: -.08, foto: "17" },
  { nombre: "Baño del pasillo", x: 1.78, y: 4.73, ang: 3.1, cab: -.14 }, { nombre: "Alcoba", x: 2.66, y: 5.4, ang: 1.98, cab: -.16, foto: "14" }, { nombre: "Ventana de la alcoba", x: .5, y: 5.88, ang: .56, cab: -.08, foto: "06" }, { nombre: "Vestier", x: .55, y: 7.27, ang: 2.86, cab: -.1, foto: "04" }, { nombre: "Baño de la alcoba", x: .36, y: 5.95, ang: -2.95, cab: -.2, foto: "07" }];
let cam, pintor, escena, casa, gTapas, marca, puntoYo, W = 1, H = 1, listo = false, modo = "inicio", parada = 0, viaje = null, pasos = null, guia = null, paseo = null; // modo: inicio | andar | arriba
const yo = { x: PARADAS[0].x, y: PARADAS[0].y, ang: PARADAS[0].ang, cab: PARADAS[0].cab }, tecla = {}, palo = { x: 0, y: 0 }, vel = { ad: 0, la: 0, gi: 0 };
const P3 = (x, y, z) => new T.Vector3(y, z, -x), giro = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };

// --- plano: muros y muebles, para la vista de arriba y el dibujo ---
const e = .12, MUROS = [[-e, 0, -.10, .04], [-e, 0, .915, 3.244], [0, .68, .909, 1.025], [-e, .73, -.10, 0], [1.52, 6.34, -.10, 0], [.18, .30, -1.67, -.10], [1.60, 1.72, -1.67, -.10], [.18, .55, -1.67, -1.55], [1.45, 1.72, -1.67, -1.55], [-e, 2.153, 3.135, 3.244], [1.648, 1.768, 3.244, 4.342], [.33, 1.768, 4.0, 4.1], [1.648, 2.157, 4.342, 4.45],
  [.33, .45, 4.0, 5.2], [.33, 2.28, 5.06, 5.20], [3.051, 3.168, 4.19, 5.65], [3.047, 6.34, 5.65, 5.77], [3.047, 3.204, 5.1, 7.0], [3.084, 3.204, 8.1, 8.29], [1.02, 3.204, 8.17, 8.29], [-e, .15, 8.17, 8.29], [-.05, .066, 5.1, 5.602], [-.05, .066, 6.31, 7.016], [-.05, .066, 7.635, 8.17], [-.04, .066, 4.2, 5.2],
  [-1.52, .066, 8.10, 8.22], [-1.52, -1.40, 6.40, 8.22], [-1.52, -.04, 6.40, 6.55], [-1.27, -1.15, 4.95, 6.55], [-1.27, -.93, 4.95, 5.07], [-1.05, -.93, 4.2, 5.07], [-1.05, .066, 4.2, 4.32], [6.22, 6.34, -.10, .22], [6.22, 6.34, 2.53, 3.78], [6.22, 6.34, 4.86, 5.77]],
  VENT = [[6.22, 6.34, .22, 2.53], [6.22, 6.34, 3.78, 4.86], [3.084, 3.204, 7.0, 8.1], [.15, 1.02, 8.17, 8.29], [.55, 1.45, -1.67, -1.55], [-e, 0, 2.05, 3.0]], CLOSET = [[-.53, -.055, 6.55, 7.0], [-.53, -.055, 7.65, 8.1]];
function tapas() {
  const g = new T.Group(), M = 2.525, pon = (q, c, z = M) => { const m = new T.Mesh(new T.PlaneGeometry(q[3] - q[2], q[1] - q[0]), new T.MeshBasicMaterial({ color: c, toneMapped: false })); m.rotation.x = -PI / 2; m.position.copy(P3((q[0] + q[1]) / 2, (q[2] + q[3]) / 2, z)); g.add(m); };
  MUROS.forEach(q => pon(q, 0x24344d)); VENT.forEach(q => pon(q, 0x8fc1d8)); CLOSET.forEach(q => pon(q, 0xa88f7e, 2.13)); pon([0, .35, 1.87, 2.785], 0xc9c4be, 2.14); pon([0, 1.92, 2.785, 3.135], 0xa88f7e, 2.16); g.visible = false; escena.add(g); return g;
}
function svgPlano(grande) {
  const c = (q, f) => `<rect x="${q[0]}" y="${q[2]}" width="${(q[1] - q[0]).toFixed(3)}" height="${(q[3] - q[2]).toFixed(3)}" fill="${f}"/>`, t = (x, y, s, g = .3, z = "") => `<text x="${x}" y="${y}" font-size="${g}" text-anchor="middle" fill="#0D1B2E" font-family="Inter,sans-serif" ${z}>${s}</text>`;
  let s = `<svg viewBox="${grande ? "-2.2 -2.35 10.4 11.3" : "-1.7 -1.85 9.75 10.3"}" role="img" aria-label="Plano aproximado del apartaestudio">` + [[0, 6.22, 0, 3.135], [2.15, 6.22, 3.1, 5.65], [1.76, 2.2, 3.24, 4.34], [2.15, 3.06, 4.3, 5.2], [.066, 3.084, 5.2, 8.17], [-1.4, 0, 6.55, 8.1]].map(q => c(q, "#fff")).join("") + [[.3, 1.6, -1.55, 0], [.45, 1.66, 4.1, 5.06], [1.6, 2.1, 4.45, 5.06], [-1.15, -.04, 5.07, 6.4], [-.93, -.04, 4.32, 5.07]].map(q => c(q, "#e4ebe8")).join("") + c([6.34, 7.9, -.1, 2.7], "#e3dccf") + CLOSET.map(q => c(q, "#b9a08d")).join("") + MUROS.map(q => c(q, "#0D1B2E")).join("") + VENT.map(q => c(q, "#8fc1d8")).join("");
  s += [[0, .56, 1.87, 3.135], [.56, 2.108, 2.55, 3.135], [1.554, 2.108, 1.0, 2.56]].map(q => c(q, "#8b807a")).join("") + c([.05, .70, 1.25, 1.85], "#b5b8bc") + c([.32, .97, -.85, -.2], "#b5b8bc") + c([-e, -.04, .04, .915], "#c9a96e") + [[.83, 2.32, 6.08, 8.1]].map(q => c(q, "#c3ced2")).join("") + [[2.32, 3.5, .03, .56], [3.18, 3.75, 4.22, 5.3], [4.18, 5.38, 4.1, 4.6], [5.47, 6.13, 5.24, 5.62], [4.33, 4.95, 5.31, 5.6], [.66, 1.99, 5.22, 5.72], [2.47, 2.95, 7.62, 8.08], [.16, .6, 7.66, 8.08], [2.7, 3.05, 6.36, 6.93], [-1.38, -.93, 6.98, 7.52], [1.8, 2.24, 3.69, 4.05]].map(q => c(q, "#a9826f")).join("") + c([3.845, 5.47, .505, 1.585], "#bcd6ce") + c([4.23, 4.92, 2.15, 3.1], "#c2535f") + c([-1.15, -.71, 5.665, 6.235], "#fff") + c([.45, .81, 4.4, 4.99], "#fff");
  return s + (grande ? t(4.65, 3.75, "Sala", .42) + t(4.65, 1.17, "Comedor", .32) + t(1.12, 2.2, "Cocina", .27) + t(1.3, -1.8, "Ropas", .3) + t(1.6, 7.0, "Alcoba", .4) + t(-.72, 7.95, "Vestier", .26) + t(-.42, 6.2, "Baño", .26) + t(1.42, 4.7, "Baño", .28) + t(7.15, 1.4, "Terraza", .28) + t(.62, .55, "Entrada", .24) + t(3.6, 8.75, "cerca de 6,2 m de la puerta a la terraza", .32) + t(6.85, 4.4, "cerca de 5,6 m", .3, 'transform="rotate(-90 6.85 4.4)"') : `<g class="yo"><path d="M0 0L1.25 -.72A1.44 1.44 0 0 1 1.25 .72Z" fill="#c9a96e" opacity=".75"/><circle r=".27" fill="#b3261e" stroke="#fff" stroke-width=".08"/></g>`) + "</svg>";
}

// --- cámara ---
const base = new T.Matrix4(), vF = new T.Vector3(), vU = new T.Vector3(), vR = new T.Vector3();
function mirar(c) {
  const cy = Math.cos(c.ang), sy = Math.sin(c.ang), cp = Math.cos(c.cab), sp = Math.sin(c.cab);
  vF.copy(P3(cy * cp, sy * cp, sp)); vR.copy(P3(-sy, cy, 0)); vU.copy(P3(-cy * sp, -sy * sp, cp)); base.makeBasis(vR, vU, vF.negate()); cam.quaternion.setFromRotationMatrix(base); cam.position.copy(P3(c.x, c.y, OJO));
}
function lente() { const v = 2 * Math.atan(Math.tan(PI / 6) / (W / H)) * 180 / PI; cam.clearViewOffset(); cam.up.set(0, 1, 0); cam.aspect = W / H; cam.fov = Math.min(80, Math.max(62, v)); cam.updateProjectionMatrix(); }
function camaraArriba() {
  const v = 38, a = W / H, k = Math.tan(v * PI / 360), util = H < 480 ? .42 : .62, vert = a >= 1, L = 8.1, A = 10.1;
  const alto = vert ? Math.max(L / (2 * k * util), A / (2 * k * a * .8)) : Math.max(A / (2 * k * util), L / (2 * k * a * .94));
  cam.fov = v; cam.aspect = a; cam.setViewOffset(W, H, 0, H < 480 ? H * .1 : H * .03, W, H); cam.up.set(vert ? 0 : -1, 0, vert ? -1 : 0); cam.position.copy(P3(2.45, 3.3, alto + 2.5)); cam.lookAt(P3(2.45, 3.3, 0)); cam.updateProjectionMatrix();
}

// --- moverse ---
function ir(i, alLlegar) { const p = PARADAS[i]; pasos = null; paseo = null; const r = ruta([yo.x, yo.y], ajustar(p.x, p.y)); viaje = { r, total: largo(r), d: 0, v: 0, a: p, i, alLlegar }; }
function seguirViaje(dt) { // camina mirando hacia donde va y al final se acomoda
  const v = viaje, q = v.total - v.d; if (quieto) { v.d = v.total; Object.assign(yo, { ang: v.a.ang, cab: v.a.cab }); }
  else {
    let meta = v.a.ang, cab = v.a.cab; if (q > .75) { const o = enRuta(v.r, v.d + .6); meta = Math.atan2(o[1] - yo.y, o[0] - yo.x); cab = -.06; }
    const g = giro(yo.ang, meta), w = 1.9 * Math.min(1, Math.abs(g) / .5); v.w = Math.min((v.w || 0) + 4 * dt, w); yo.ang += Math.sign(g) * Math.min(Math.abs(g), v.w * dt); yo.cab += (cab - yo.cab) * (1 - Math.exp(-3 * dt));
    const lento = Math.max(.12, 1 - Math.abs(g) / 1.3); v.v = Math.min(v.v + 1.6 * dt, 1.15 * lento, Math.sqrt(2.2 * q) + .02); v.d = Math.min(v.total, v.d + v.v * dt);
  }
  [yo.x, yo.y] = enRuta(v.r, v.d); if (v.total - v.d < .004 && Math.abs(giro(yo.ang, v.a.ang)) < .02) { viaje = null; parada = v.i; pintarUI(); v.alLlegar && v.alLlegar(); }
}
function paso(dt) {
  if (viaje) return seguirViaje(dt); if (paseo) { paseo.t += dt; const u = Math.min(1, paseo.t / 5); yo.ang = paseo.a + Math.sin(u * 2 * PI) * .3; if (u >= 1) paseo = null; } if (modo !== "andar") return;
  const ad = (tecla.ArrowUp || tecla.w ? 1 : 0) - (tecla.ArrowDown || tecla.s ? 1 : 0) - palo.y, la = (tecla.d ? 1 : 0) - (tecla.a ? 1 : 0), gi = (tecla.ArrowRight ? 1 : 0) - (tecla.ArrowLeft ? 1 : 0) + palo.x, su = 1 - Math.exp(-dt * (quieto ? 60 : 9));
  vel.ad += (ad - vel.ad) * su; vel.la += (la - vel.la) * su; vel.gi += (gi - vel.gi) * su; if (Math.abs(vel.gi) > .002) yo.ang += vel.gi * 1.2 * dt; const c = Math.cos(yo.ang), s = Math.sin(yo.ang), v = ANDA * dt;
  if (ad || la) pasos = null; if (pasos) { if (quieto) { [yo.x, yo.y] = enRuta(pasos.r, pasos.hasta); pasos = null; } else pasos = andarPasos(yo, pasos, dt); } else if (Math.abs(vel.ad) + Math.abs(vel.la) > .01) mover(yo, (c * vel.ad - s * vel.la) * v, (s * vel.ad + c * vel.la) * v);
}

// --- modos ---
const fotoDe = () => { const p = PARADAS[parada]; return !viaje && !pasos && p.foto && Math.hypot(yo.x - p.x, yo.y - p.y) < .3 ? p : null; };
function verFoto() { const p = fotoDe(); if (!p) return; quien = document.activeElement; $("i-foto").src = `fotos/${p.foto}.jpg`; $("i-foto").alt = "Foto real: " + p.nombre; $("t-foto").textContent = "Foto real: " + p.nombre; $("foto").hidden = false; $("x-foto").focus(); }
function letrero(t, ms = 3600) { const p = $("pista"); p.textContent = t; p.classList.add("si"); clearTimeout(letrero.t); letrero.t = setTimeout(() => p.classList.remove("si"), ms); }
function cuarto() { const { x, y } = yo; return y < -.05 ? "Zona de ropas" : x < 0 || x < .4 && y > 5.7 && y < 6.2 ? (y > 6.45 ? "Vestier" : "Baño de la alcoba") : y > 5.15 ? "Alcoba" : x < 2.1 && y > 4 ? "Baño del pasillo" : x < 3.06 && y > 3.85 ? "Pasillo" : x < 2.9 && y < 3 ? (x < 2.2 && y < .9 ? "Entrada" : "Cocina") : y < 1.96 ? "Comedor" : "Sala"; }
function pintarUI() {
  vista.classList.toggle("encima", modo === "arriba"); vista.classList.toggle("andando", modo === "andar" && tactil); $("b-guia").textContent = guia ? "Parar" : "Recorrido guiado"; $("b-bajar").hidden = modo !== "arriba"; $("b-guia").hidden = modo === "arriba"; const f = fotoDe(); $("b-foto").hidden = !f || !!guia || modo !== "andar";
  document.querySelectorAll("#paradas button").forEach((b, i) => b.setAttribute("aria-current", !!(viaje ? viaje.i === i : i === parada && Math.hypot(yo.x - PARADAS[i].x, yo.y - PARADAS[i].y) < .3) && modo === "andar"));
}
const cambiar = arriba => { gTapas.visible = arriba; casa.afuera.forEach(o => o.visible = !arriba); };
const bajar = () => { cambiar(false); modo = "andar"; pintarUI(); }, entrar = () => { if (modo !== "inicio") return; vista.classList.remove("inicio"); $("entrada").classList.add("fuera"); $("entrada").inert = true; modo = "andar"; pintarUI(); };
const pista = () => letrero(tactil ? "Cada toque en el piso es un paso. Arrastra para mirar" : "Cada clic en el piso es un paso. Arrastra para mirar o usa las flechas");
function aParada(i, sigue) { if (modo === "arriba") bajar(); ir(i, sigue); pintarUI(); }
function verArriba() { pararGuia(); pasos = viaje = paseo = null; modo = "arriba"; cambiar(true); letrero("Toca un punto del piso para bajar ahí"); pintarUI(); }
function pararGuia() { paseo = null; if (guia) { clearTimeout(guia.t); guia = null; if (viaje) viaje.alLlegar = null; pintarUI(); } }
function guiar(i = 0) { if (i >= PARADAS.length) { pararGuia(); letrero("Fin del recorrido. Ahora camina por tu cuenta."); return; } guia ||= {}; aParada(i, () => { if (!guia) return; if (!quieto) paseo = { t: 0, a: yo.ang }; guia.t = setTimeout(() => guiar(i + 1), 5200); }); }

// --- toques ---
const rayo = new T.Raycaster();
function toque(px, py) {
  rayo.setFromCamera(new T.Vector2(px / W * 2 - 1, 1 - py / H * 2), cam); const g = rayo.intersectObjects(casa.casa.children.filter(o => o.userData.solido), false)[0]; if (!g) return;
  const n = g.face.normal, x = -g.point.z - n.z * .3, y = g.point.x + n.x * .3; if (modo === "arriba") { const [a, b] = ajustar(-g.point.z, g.point.x); Object.assign(yo, { x: a, y: b, cab: -.06, ang: b < -.05 ? -2 : a < 0 ? (b > 6.45 ? 3.14 : -2.6) : b > 5.15 ? (a > 1.6 ? 2.1 : .4) : a < 2.1 && b > 4 ? 3.1 : a < 3.06 && b > 3.85 ? 1.57 : a > 4.6 ? -2.8 : a < 2.2 && b > .9 ? 1.9 : .4 }); bajar(); return; }
  viaje = null; const t = tocar(yo, x, y, pasos); if (!t) return; pasos = t; const m = enRuta(t.r, t.hasta); marca.m.position.copy(P3(m[0], m[1], .012)); marca.t = 1; pintarUI();
}
let dedo = null, quien;
lienzo.addEventListener("pointerdown", ev => { if (dedo || !listo || modo === "inicio") return; pararGuia(); try { lienzo.setPointerCapture(ev.pointerId); } catch { } dedo = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, movio: false }; });
lienzo.addEventListener("pointermove", ev => {
  if (!dedo || ev.pointerId !== dedo.id) return; const dx = ev.clientX - dedo.x, dy = ev.clientY - dedo.y; dedo.x = ev.clientX; dedo.y = ev.clientY; if (Math.hypot(ev.clientX - dedo.x0, ev.clientY - dedo.y0) > 8) dedo.movio = true; if (!dedo.movio || modo !== "andar") return;
  viaje = null; const k = cam.fov * PI / 180 / H; yo.ang -= dx * k * 1.15; yo.cab = Math.max(-1.1, Math.min(.9, yo.cab + dy * k));
});
const soltar = ev => { if (!dedo || ev.pointerId !== dedo.id) return; const d = dedo; dedo = null; if (ev.type === "pointerup" && !d.movio) { const r = lienzo.getBoundingClientRect(); toque(ev.clientX - r.left, ev.clientY - r.top); } };
lienzo.addEventListener("pointerup", soltar); lienzo.addEventListener("pointercancel", soltar);
const pal = $("palanca"); let pid = null; const moverPalo = ev => { const r = pal.getBoundingClientRect(); let x = (ev.clientX - r.left - r.width / 2) / 40, y = (ev.clientY - r.top - r.height / 2) / 40; const l = Math.hypot(x, y); if (l > 1) x /= l, y /= l; palo.x = Math.abs(x) < .15 ? 0 : x * .75; palo.y = Math.abs(y) < .1 ? 0 : y; pal.firstElementChild.style.transform = `translate(${x * 30}px,${y * 30}px)`; };
pal.addEventListener("pointerdown", ev => { pid = ev.pointerId; try { pal.setPointerCapture(pid); } catch { } pararGuia(); viaje = null; moverPalo(ev); }); pal.addEventListener("pointermove", ev => ev.pointerId === pid && moverPalo(ev));
for (const t of ["pointerup", "pointercancel"]) pal.addEventListener(t, ev => { if (ev.pointerId !== pid) return; pid = null; palo.x = palo.y = 0; pal.firstElementChild.style.transform = ""; });
const CAMINA = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"], cual = ev => ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
addEventListener("keydown", ev => { const abierto = !$("info").hidden || !$("foto").hidden; if (ev.key === "Escape" && abierto) return cerrarInfo(); const k = cual(ev); if (!CAMINA.includes(k) || abierto || !listo || ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); entrar(); if (modo === "arriba") bajar(); tecla[k] = true; pararGuia(); viaje = null; });
addEventListener("keyup", ev => { delete tecla[cual(ev)]; }); addEventListener("blur", () => { for (const k in tecla) delete tecla[k]; });
const cerrarInfo = () => { $("info").hidden = $("foto").hidden = true; quien && quien.focus(); };

// --- arranque ---
let antes = 0, nitidez = 2, visto = "", lentos = 0, cuadros = 0;
function medir() { W = vista.clientWidth || 1; H = vista.clientHeight || 1; if (pintor) { pintor.setPixelRatio(Math.min(devicePixelRatio || 1, nitidez)); pintor.setSize(W, H, false); visto = ""; } }
function vigilar(ms) { // si el celular se queda corto, baja un poco la nitidez para que siga fluido
  if (document.hidden || ms > 400) return; cuadros++; lentos += ms > 30 ? 1 : 0; if (cuadros < 45) return; if (lentos > 24 && nitidez > 1) { nitidez = Math.max(1, Math.min(nitidez, devicePixelRatio || 1) - .35); medir(); } cuadros = lentos = 0;
}
function cuadro(t) {
  requestAnimationFrame(cuadro); const ms = t - antes || 0, dt = Math.min(.05, ms / 1000); antes = t; paso(dt); const arriba = modo === "arriba"; if (arriba) camaraArriba(); else { lente(); mirar(yo); }
  if (marca.t > 0) { marca.t = Math.max(0, marca.t - dt * .8); marca.m.material.opacity = marca.t; } marca.m.visible = marca.t > 0; const q = arriba ? "Desde arriba" : cuarto(); if ($("donde").textContent !== q) $("donde").textContent = q;
  puntoYo.setAttribute("transform", `translate(${yo.x} ${yo.y}) rotate(${yo.ang * 180 / PI})`);
  const ahora = [yo.x, yo.y, yo.ang, yo.cab, arriba, W, H, nitidez, marca.t].join(); if (ahora === visto) return; if (visto) vigilar(ms); visto = ahora; if (!arriba) casa.reflejar(cam); pintor.render(escena, cam); // si nada cambió, no se vuelve a dibujar
}
async function iniciar() {
  medir(); new ResizeObserver(medir).observe(vista); $("paradas").innerHTML = PARADAS.map((p, i) => `<button data-i="${i}">${p.nombre}</button>`).join(""); $("mini").innerHTML = svgPlano(false); $("plano").innerHTML = svgPlano(true); puntoYo = document.querySelector("#mini .yo");
  $("paradas").onclick = ev => { const b = ev.target.closest("button"); if (b && listo) { pararGuia(); aParada(+b.dataset.i); } }; $("b-guia").onclick = () => guia ? pararGuia() : guiar(0); $("b-bajar").onclick = bajar; $("mini").onclick = () => modo === "arriba" ? bajar() : verArriba();
  $("e-guia").onclick = () => { entrar(); guiar(0); }; $("e-caminar").onclick = () => { entrar(); pista(); }; $("b-info").onclick = () => { quien = document.activeElement; pararGuia(); $("info").hidden = false; $("x-info").focus(); }; $("x-info").onclick = $("x-foto").onclick = cerrarInfo; $("b-foto").onclick = verFoto; $("foto").onclick = ev => ev.target === $("foto") && cerrarInfo(); $("info").onclick = ev => ev.target === $("info") && cerrarInfo();
  const barra = $("carga").firstElementChild; let av = 6; const reloj = setInterval(() => { av += (92 - av) * .08; barra.style.width = av + "%"; }, 250);
  pintor = new T.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" }); escena = new T.Scene(); escena.background = new T.Color(0x0d1b2e); cam = new T.PerspectiveCamera(60, 1, .05, 90); pintor.toneMapping = T.CustomToneMapping;
  casa = await hacerCasa(pintor, escena, tactil); clearInterval(reloj); gTapas = tapas(); marca = { t: 0, m: new T.Mesh(new T.RingGeometry(.1, .15, 32), new T.MeshBasicMaterial({ color: 0xc9a96e, transparent: true, toneMapped: false })) }; marca.m.rotation.x = -PI / 2; escena.add(marca.m);
  medir(); lente(); mirar(yo); await pintor.compileAsync(escena, cam); listo = true; performance.mark("listo"); vista.classList.add("listo"); pintarUI(); for (const [i, t] of [["e-guia", "Ver el recorrido guiado"], ["e-caminar", "Caminar por mi cuenta"]]) { $(i).disabled = false; $(i).textContent = t; } requestAnimationFrame(cuadro);
}
iniciar().catch(er => { console.error(er); vista.classList.remove("inicio"); $("entrada").hidden = true; $("error").hidden = false; for (const i of ["mini", "b-guia", "b-foto", "paradas"]) $(i).hidden = true; });
