// Recorrido del apartamento de Santa Lucía. Ejes: x desde la puerta hacia la ventana de la sala, y desde el fondo hacia el muro largo, z hacia arriba.
import * as T from "three";
import { hacerCasa } from "./casa.js";
import { ANDA, ajustar, ruta, largo, enRuta, tocar, andarPasos, mover } from "./camina.js";
const $ = i => document.getElementById(i), vista = $("vista"), lienzo = $("lienzo"), OJO = 1.5, PI = Math.PI;
const quieto = matchMedia("(prefers-reduced-motion:reduce)").matches, tactil = matchMedia("(pointer:coarse)").matches;
const PARADAS = [ // dónde se para uno, hacia dónde mira (ang 0 es hacia la ventana, crece hacia el muro largo) y la foto real de ese lado
  { nombre: "Entrada", x: .5, y: 5.62, ang: -.1, cab: -.08 }, { nombre: "Cocina", x: 2.55, y: 5.5, ang: -1.62, cab: -.3, foto: "01" }, { nombre: "Sala", x: 4.02, y: 5.6, ang: -.42, cab: -.06, foto: "04" }, { nombre: "Desde la ventana", x: 6.35, y: 5.4, ang: -2.78, cab: -.1, foto: "07" },
  { nombre: "Baño", x: 3.64, y: 3.38, ang: -2.5, cab: -.3, foto: "14" }, { nombre: "Alcoba 1", x: 2.3, y: .75, ang: .3, cab: -.06, foto: "08" }, { nombre: "Clóset 1", x: 4.0, y: 1.95, ang: -2.55, cab: -.07, foto: "11" }, { nombre: "Balcón", x: 3.75, y: .75, ang: -.06, cab: -.12, foto: "03" },
  { nombre: "Alcoba 2", x: 5.5, y: 3.3, ang: -.72, cab: -.06, foto: "13" }, { nombre: "Clóset 2", x: 6.7, y: 2.75, ang: -2.9, cab: -.1 }];
let cam, pintor, escena, casa, gTapas, marca, puntoYo, W = 1, H = 1, listo = false, modo = "inicio", parada = 0, viaje = null, pasos = null, guia = null, paseo = null; // modo: inicio | andar | arriba
const yo = { x: PARADAS[0].x, y: PARADAS[0].y, ang: PARADAS[0].ang, cab: PARADAS[0].cab }, tecla = {}, palo = { x: 0, y: 0 }, vel = { ad: 0, la: 0, gi: 0 };
const P3 = (x, y, z) => new T.Vector3(y, z, -x), giro = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };

// --- plano: muros y muebles, para la vista de arriba y el dibujo ---
const e = .12, L = 6.966, MUROS = [[-e, 7.09, 6.015, 6.135], [-e, 0, 4.5, 5.165], [-e, 1.342, 4.5, 4.6], [1.24, 1.342, 3.857, 5.205], [1.15, 3.764, 3.857, 3.94], [3.68, 3.764, 3.707, 3.94], [1.15, 1.27, 2.455, 3.94], [1.15, 2.28, 2.455, 2.886], [2.28, 3.73, 2.455, 2.553], [3.68, 3.764, 2.455, 3.043],
  [1.29, 1.41, -e, 2.553], [1.29, 1.9, 2.455, 2.553], [1.29, 4.63, -e, 0], [4.523, 4.63, 1.21, 2.966], [4.523, 7.148, 1.25, 1.405], [7.028, 7.148, 1.25, 2.465], [7.028, 7.148, 3.69, 3.897], [4.538, 7.148, 3.718, 3.897]], VENT = [[L, 7.09, 3.897, 6.015], [7.028, 7.148, 2.465, 3.69], [4.523, 4.63, 0, 1.21]], CLOSET = [[1.41, 1.862, 0, 2.455], [4.63, 5.145, 1.405, 2.905], [0, 1.24, 4.6, 5.144]];
function tapas() {
  const g = new T.Group(), M = 2.29, pon = (q, c, z = M) => { const m = new T.Mesh(new T.PlaneGeometry(q[3] - q[2], q[1] - q[0]), new T.MeshBasicMaterial({ color: c, toneMapped: false })); m.rotation.x = -PI / 2; m.position.copy(P3((q[0] + q[1]) / 2, (q[2] + q[3]) / 2, z)); g.add(m); };
  MUROS.forEach(q => pon(q, 0x24344d)); VENT.forEach(q => pon(q, 0x8fc1d8)); CLOSET.forEach(q => pon(q, 0xa88f7e)); pon([1.98, 3.15, 3.94, 4.268], 0xa88f7e, 2.13); g.visible = false; escena.add(g); return g;
}
function svgPlano(grande) {
  const c = (q, f) => `<rect x="${q[0]}" y="${q[2]}" width="${(q[1] - q[0]).toFixed(3)}" height="${(q[3] - q[2]).toFixed(3)}" fill="${f}"/>`, t = (x, y, s, g = .3, z = "") => `<text x="${x}" y="${y}" font-size="${g}" text-anchor="middle" fill="#0D1B2E" font-family="Inter,sans-serif" ${z}>${s}</text>`;
  let s = `<svg viewBox="${grande ? "-.5 -.75 8.1 7.7" : "-.25 -.25 7.55 6.5"}" role="img" aria-label="Plano aproximado del apartamento">` + c([-.1, 7, 3.9, 6.05], "#fff") + c([3.7, 4.6, 2.4, 4], "#fff") + c([1.4, 4.6, -.05, 2.5], "#fff") + c([4.55, 7.1, 1.35, 3.8], "#fff") + c([1.2, 3.75, 2.5, 3.9], "#e4ebe8") + c([4.63, 5.27, -.14, 1.25], "#e3cfc2") + CLOSET.map(q => c(q, "#b9a08d")).join("") + MUROS.map(q => c(q, "#0D1B2E")).join("") + VENT.map(q => c(q, "#8fc1d8")).join("");
  s += c([1.98, 3.158, 3.94, 4.505], "#8b8e91") + c([3.158, 3.752, 3.94, 5.163], "#b9a08d") + c([-e, -.04, 5.165, 5.976], "#c9a96e") + c([2.31, 2.36, 2.886, 3.857], "#7fae9f") + c([2.92, 3.56, 2.553, 2.95], "#fff") + `<ellipse cx="2.52" cy="3.08" rx=".19" ry=".32" fill="#fff" stroke="#777" stroke-width=".02"/>`;
  return s + (grande ? t(5.4, 5.1, "Sala", .36) + t(2.45, 5.55, "Cocina", .28) + t(3.2, 3.4, "Baño", .22) + t(3.2, 1.35, "Alcoba 1", .34) + t(6.1, 2.65, "Alcoba 2", .3) + t(4.95, .62, "Balcón", .19, 'transform="rotate(-90 4.95 .62)"') + t(.62, 5.68, "Entrada", .24) + t(3.5, 6.6, "cerca de 7 m", .28) + t(3.2, -.3, "cerca de 2,7 m, más el clóset", .26) + t(7.45, 5, "cerca de 2,1 m", .24, 'transform="rotate(-90 7.45 5)"') : `<g class="yo"><path d="M0 0L.95 -.55A1.1 1.1 0 0 1 .95 .55Z" fill="#c9a96e" opacity=".75"/><circle r=".2" fill="#b3261e" stroke="#fff" stroke-width=".06"/></g>`) + "</svg>";
}

// --- cámara ---
const base = new T.Matrix4(), vF = new T.Vector3(), vU = new T.Vector3(), vR = new T.Vector3();
function mirar(c) {
  const cy = Math.cos(c.ang), sy = Math.sin(c.ang), cp = Math.cos(c.cab), sp = Math.sin(c.cab);
  vF.copy(P3(cy * cp, sy * cp, sp)); vR.copy(P3(-sy, cy, 0)); vU.copy(P3(-cy * sp, -sy * sp, cp)); base.makeBasis(vR, vU, vF.negate()); cam.quaternion.setFromRotationMatrix(base); cam.position.copy(P3(c.x, c.y, OJO));
}
function lente() { const v = 2 * Math.atan(Math.tan(PI / 6) / (W / H)) * 180 / PI; cam.clearViewOffset(); cam.up.set(0, 1, 0); cam.aspect = W / H; cam.fov = Math.min(80, Math.max(62, v)); cam.updateProjectionMatrix(); }
function camaraArriba() {
  const v = 38, a = W / H, k = Math.tan(v * PI / 360), util = H < 480 ? .42 : .62, vert = a < 1, L = 7.7, A = 6.5;
  const alto = vert ? Math.max(L / (2 * k * util), A / (2 * k * a * .94)) : Math.max(A / (2 * k * util), L / (2 * k * a * .8));
  cam.fov = v; cam.aspect = a; cam.setViewOffset(W, H, 0, H < 480 ? H * .1 : H * .03, W, H); cam.up.set(vert ? 0 : -1, 0, vert ? -1 : 0); cam.position.copy(P3(3.5, 3.0, alto + 2.2)); cam.lookAt(P3(3.5, 3.0, 0)); cam.updateProjectionMatrix();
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
function cuarto() { const { x, y } = yo; return y > 3.93 ? (x < 1.4 ? "Entrada" : x < 3.77 ? "Cocina" : "Sala") : x < 3.72 && y > 2.6 ? "Baño" : x > 4.6 ? "Alcoba 2" : y < 2.5 ? "Alcoba 1" : "Paso a las alcobas"; }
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
  const n = g.face.normal, x = -g.point.z - n.z * .3, y = g.point.x + n.x * .3; if (modo === "arriba") { const [a, b] = ajustar(-g.point.z, g.point.x); Object.assign(yo, { x: a, y: b, cab: -.06, ang: b > 3.93 ? (a > 4.6 ? 3 : -.1) : a < 3.72 && b > 2.6 ? -2.6 : a > 4.6 ? -.4 : b < 2.5 ? -.1 : -1.57 }); bajar(); return; }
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
  medir(); listo = true; performance.mark("listo"); vista.classList.add("listo"); pintarUI(); for (const [i, t] of [["e-guia", "Ver el recorrido guiado"], ["e-caminar", "Caminar por mi cuenta"]]) { $(i).disabled = false; $(i).textContent = t; } requestAnimationFrame(cuadro);
}
iniciar().catch(er => { console.error(er); vista.classList.remove("inicio"); $("entrada").hidden = true; $("error").hidden = false; for (const i of ["mini", "b-guia", "b-foto", "paradas"]) $(i).hidden = true; });
