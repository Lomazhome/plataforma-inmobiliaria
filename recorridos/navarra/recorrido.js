// Recorrido del apartaestudio de Navarra. Ejes: x desde la puerta hacia la ventana, y desde ropas y alcoba hacia el muro largo, z hacia arriba.
import * as T from "three";
import { hacerCasa } from "./casa.js";
import { ANDA, ajustar, ruta, largo, enRuta, tocar, andarPasos, mover } from "./camina.js";
const $ = i => document.getElementById(i), vista = $("vista"), lienzo = $("lienzo"), OJO = 1.5, PI = Math.PI;
const quieto = matchMedia("(prefers-reduced-motion:reduce)").matches, tactil = matchMedia("(pointer:coarse)").matches;
const PARADAS = [ // dónde se para uno y hacia dónde mira: ang 0 es hacia la ventana, crece hacia el muro largo
  { nombre: "Entrada", x: .42, y: 4.5, ang: -.12, cab: -.08 }, { nombre: "Vista", x: 4.35, y: 4.05, ang: -.02, cab: -.03 }, { nombre: "Sala", x: 5.15, y: 4.75, ang: -2.98, cab: -.1 }, { nombre: "Cocina", x: 1.6, y: 3.32, ang: -2.5, cab: -.3 },
  { nombre: "Ropas", x: 1.18, y: 2.75, ang: -1.86, cab: -.24 }, { nombre: "Baño", x: 2.38, y: 2.3, ang: -1.96, cab: -.34 }, { nombre: "Alcoba", x: 3.9, y: 1.55, ang: -.03, cab: -.08 }, { nombre: "Clóset", x: 5.75, y: 1.75, ang: -2.93, cab: -.08 }];
let cam, pintor, escena, casa, gTapas, marca, puntoYo, W = 1, H = 1, listo = false, modo = "inicio", parada = 0, viaje = null, pasos = null, guia = null, paseo = null; // modo: inicio | andar | arriba
const yo = { x: PARADAS[0].x, y: PARADAS[0].y, ang: PARADAS[0].ang, cab: PARADAS[0].cab }, tecla = {}, palo = { x: 0, y: 0 }, vel = { ad: 0, la: 0, gi: 0 };
const P3 = (x, y, z) => new T.Vector3(y, z, -x), giro = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };

// --- plano: muros y muebles, para la vista de arriba y el dibujo ---
const e = .12, MUROS = [[-e, 5.668, 5.4, 5.52], [-e, 0, 3.904, 5.4], [-.32, 0, 3.904, 4.02], [-.32, 0, 2.93, 3.045], [-.32, -.2, 3.045, 3.904], [-e, 0, .24, 3.045], [-e, 1.461, .24, .36], [1.461, 1.578, -.07, 2.099], [1.578, 2.01, 1.96, 2.099], [2.01, 2.118, 1.96, 3.03], [2.702, 2.992, 1.96, 2.062], [1.578, 2.81, -.07, .05], [2.691, 2.992, -.07, 2.062], [2.992, 6.287, 2.81, 3.026], [2.992, 6.287, 0, .122], [5.548, 5.668, 3.026, 3.142], [5.548, 5.668, 4.88, 5.4], [6.167, 6.287, .122, .452], [6.167, 6.287, 2.408, 2.81]], VENT = [[5.548, 5.668, 3.142, 4.88], [6.167, 6.287, .452, 2.408]];
function tapas() {
  const g = new T.Group(), M = 2.233, pon = (q, c, z = M) => { const m = new T.Mesh(new T.PlaneGeometry(q[3] - q[2], q[1] - q[0]), new T.MeshBasicMaterial({ color: c, toneMapped: false })); m.rotation.x = -PI / 2; m.position.copy(P3((q[0] + q[1]) / 2, (q[2] + q[3]) / 2, z)); g.add(m); };
  MUROS.forEach(q => pon(q, 0x24344d)); VENT.forEach(q => pon(q, 0x8fc1d8)); pon([2.992, 3.56, .122, 2.01], 0xa3543f); pon([0, .31, .545, 1.79], 0xa3543f, 1.985); pon([0, .31, 2.395, 3], 0xa3543f, 1.985); g.visible = false; escena.add(g); return g;
}
function svgPlano(grande) {
  const c = (q, f) => `<rect x="${q[0]}" y="${q[2]}" width="${(q[1] - q[0]).toFixed(3)}" height="${(q[3] - q[2]).toFixed(3)}" fill="${f}"/>`, t = (x, y, s, g = .3, z = "") => `<text x="${x}" y="${y}" font-size="${g}" text-anchor="middle" fill="#0D1B2E" font-family="Inter,sans-serif" ${z}>${s}</text>`;
  let s = `<svg viewBox="${grande ? "-.75 -.6 7.6 6.75" : "-.4 -.15 6.8 5.75"}" role="img" aria-label="Plano aproximado del apartaestudio">` + c([-.05, 5.6, 2.9, 5.45], "#fff") + c([-.2, 0, 3, 3.95], "#fff") + c([-.05, 1.5, .3, 3], "#fff") + c([1.5, 3.05, 2, 3], "#fff") + c([3, 6.2, .1, 2.85], "#fff") + c([1.55, 2.72, 0, 2.05], "#e4ebe8") + MUROS.map(q => c(q, "#0D1B2E")).join("") + VENT.map(q => c(q, "#8fc1d8")).join("");
  s += c([2.992, 3.56, .122, 2.01], "#b8664f") + c([0, .553, 1.807, 3.01], "#4a4d52") + c([0, .56, 1.25, 1.807], "#f1e9d2") + c([1.578, 1.95, 1.15, 1.96], "#b8664f") + c([-.2, -.12, 3.045, 3.904], "#c9a96e") + c([1.578, 2.691, .74, .8], "#7fae9f") + `<ellipse cx="2" cy=".96" rx=".24" ry=".17" fill="#fff" stroke="#777" stroke-width=".02"/>`;
  return s + (grande ? t(2.9, 4.35, "Sala", .36) + t(1.02, 2.5, "Cocina", .24) + t(1.0, .85, "Ropas", .24) + t(2.3, 1.5, "Baño", .22) + t(4.8, 1.5, "Alcoba", .36) + t(3.28, 1.1, "Clóset", .24, 'transform="rotate(-90 3.28 1.1)" style="fill:#fff"') + t(2.8, 5.9, "cerca de 5,5 m", .28) + t(4.6, -.2, "cerca de 3,2 m", .28) + t(6.2, 4.1, "cerca de 2,4 m", .28, 'transform="rotate(-90 6.2 4.1)"') + t(.45, 3.55, "Entrada", .24) : `<g class="yo"><path d="M0 0L.95 -.55A1.1 1.1 0 0 1 .95 .55Z" fill="#c9a96e" opacity=".75"/><circle r=".2" fill="#b3261e" stroke="#fff" stroke-width=".06"/></g>`) + "</svg>";
}

// --- cámara ---
const base = new T.Matrix4(), vF = new T.Vector3(), vU = new T.Vector3(), vR = new T.Vector3();
function mirar(c) {
  const cy = Math.cos(c.ang), sy = Math.sin(c.ang), cp = Math.cos(c.cab), sp = Math.sin(c.cab);
  vF.copy(P3(cy * cp, sy * cp, sp)); vR.copy(P3(-sy, cy, 0)); vU.copy(P3(-cy * sp, -sy * sp, cp)); base.makeBasis(vR, vU, vF.negate()); cam.quaternion.setFromRotationMatrix(base); cam.position.copy(P3(c.x, c.y, OJO));
}
function lente() { const v = 2 * Math.atan(Math.tan(PI / 6) / (W / H)) * 180 / PI; cam.clearViewOffset(); cam.up.set(0, 1, 0); cam.aspect = W / H; cam.fov = Math.min(80, Math.max(62, v)); cam.updateProjectionMatrix(); }
function camaraArriba() {
  const v = 38, a = W / H, k = Math.tan(v * PI / 360), util = H < 480 ? .42 : .62, vert = a < 1, L = 7, A = 6;
  const alto = vert ? Math.max(L / (2 * k * util), A / (2 * k * a * .94)) : Math.max(A / (2 * k * util), L / (2 * k * a * .8));
  cam.fov = v; cam.aspect = a; cam.setViewOffset(W, H, 0, H < 480 ? H * .1 : H * .03, W, H); cam.up.set(vert ? 0 : -1, 0, vert ? -1 : 0); cam.position.copy(P3(2.95, 2.72, alto + 2.2)); cam.lookAt(P3(2.95, 2.72, 0)); cam.updateProjectionMatrix();
}

// --- moverse ---
function ir(i, alLlegar) { const p = PARADAS[i]; pasos = null; paseo = null; const r = ruta([yo.x, yo.y], ajustar(p.x, p.y)); viaje = { r, total: largo(r), d: 0, v: 0, a: p, i, alLlegar }; }
function seguirViaje(dt) { // camina mirando hacia donde va y al final se acomoda
  const v = viaje, q = v.total - v.d; if (quieto) { v.d = v.total; Object.assign(yo, { ang: v.a.ang, cab: v.a.cab }); }
  else {
    let meta = v.a.ang, cab = v.a.cab; if (q > .75) { const o = enRuta(v.r, v.d + .6); meta = Math.atan2(o[1] - yo.y, o[0] - yo.x); cab = -.06; }
    const g = giro(yo.ang, meta), w = 1.45 * Math.min(1, Math.abs(g) / .5); v.w = Math.min((v.w || 0) + 4 * dt, w); yo.ang += Math.sign(g) * Math.min(Math.abs(g), v.w * dt); yo.cab += (cab - yo.cab) * (1 - Math.exp(-3 * dt));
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
function letrero(t, ms = 3600) { const p = $("pista"); p.textContent = t; p.classList.add("si"); clearTimeout(letrero.t); letrero.t = setTimeout(() => p.classList.remove("si"), ms); }
function cuarto() { const { x, y } = yo; return y > 3.05 ? "Sala" : x < 1.8 ? y < 1.3 ? "Zona de ropas" : "Cocina" : x > 3 ? "Alcoba" : y < 2 ? "Baño" : "Paso a la alcoba"; }
function pintarUI() {
  vista.classList.toggle("encima", modo === "arriba"); vista.classList.toggle("andando", modo === "andar" && tactil); $("b-guia").textContent = guia ? "Parar" : "Recorrido guiado"; $("b-bajar").hidden = modo !== "arriba"; $("b-guia").hidden = modo === "arriba";
  document.querySelectorAll("#paradas button").forEach((b, i) => b.setAttribute("aria-current", !!(viaje ? viaje.i === i : i === parada && Math.hypot(yo.x - PARADAS[i].x, yo.y - PARADAS[i].y) < .3) && modo === "andar"));
}
const bajar = () => { gTapas.visible = false; modo = "andar"; pintarUI(); }, entrar = () => { if (modo !== "inicio") return; vista.classList.remove("inicio"); $("entrada").classList.add("fuera"); $("entrada").inert = true; modo = "andar"; pintarUI(); };
const pista = () => letrero(tactil ? "Cada toque en el piso es un paso. Arrastra para mirar" : "Cada clic en el piso es un paso. Arrastra para mirar o usa las flechas");
function aParada(i, sigue) { if (modo === "arriba") bajar(); ir(i, sigue); pintarUI(); }
function verArriba() { pararGuia(); pasos = viaje = paseo = null; modo = "arriba"; gTapas.visible = true; letrero("Toca un punto del piso para bajar ahí"); pintarUI(); }
function pararGuia() { paseo = null; if (guia) { clearTimeout(guia.t); guia = null; if (viaje) viaje.alLlegar = null; pintarUI(); } }
function guiar(i = 0) { if (i >= PARADAS.length) { pararGuia(); letrero("Fin del recorrido. Ahora camina por tu cuenta."); return; } guia ||= {}; aParada(i, () => { if (!guia) return; if (!quieto) paseo = { t: 0, a: yo.ang }; guia.t = setTimeout(() => guiar(i + 1), 5200); }); }

// --- toques ---
const rayo = new T.Raycaster();
function toque(px, py) {
  rayo.setFromCamera(new T.Vector2(px / W * 2 - 1, 1 - py / H * 2), cam); const g = rayo.intersectObjects(casa.casa.children.filter(o => o.userData.solido), false)[0]; if (!g) return;
  const n = g.face.normal, x = -g.point.z - n.z * .3, y = g.point.x + n.x * .3; if (modo === "arriba") { const [a, b] = ajustar(-g.point.z, g.point.x); Object.assign(yo, { x: a, y: b, cab: -.06, ang: b > 3.05 ? (a > 3 ? 3.1 : -.1) : a < 1.8 ? -1.57 : a < 3 ? -1.8 : a > 4.6 ? 3 : -.2 }); bajar(); return; }
  viaje = null; const t = tocar(yo, x, y, pasos); if (!t) return; pasos = t; const m = enRuta(t.r, t.hasta); marca.m.position.copy(P3(m[0], m[1], .012)); marca.t = 1; pintarUI();
}
let dedo = null;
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
addEventListener("keydown", ev => { if (ev.key === "Escape" && !$("info").hidden) return cerrarInfo(); const k = cual(ev); if (!CAMINA.includes(k) || !$("info").hidden || !listo || ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); entrar(); if (modo === "arriba") bajar(); tecla[k] = true; pararGuia(); viaje = null; });
addEventListener("keyup", ev => { delete tecla[cual(ev)]; }); addEventListener("blur", () => { for (const k in tecla) delete tecla[k]; });
let quien; const cerrarInfo = () => { $("info").hidden = true; quien && quien.focus(); };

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
  $("e-guia").onclick = () => { entrar(); guiar(0); }; $("e-caminar").onclick = () => { entrar(); pista(); }; $("b-info").onclick = () => { quien = document.activeElement; pararGuia(); $("info").hidden = false; $("x-info").focus(); }; $("x-info").onclick = cerrarInfo; $("info").onclick = ev => ev.target === $("info") && cerrarInfo();
  const barra = $("carga").firstElementChild; let av = 6; const reloj = setInterval(() => { av += (92 - av) * .08; barra.style.width = av + "%"; }, 250);
  pintor = new T.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" }); escena = new T.Scene(); escena.background = new T.Color(0x0d1b2e); cam = new T.PerspectiveCamera(60, 1, .05, 80); pintor.toneMapping = T.CustomToneMapping;
  casa = await hacerCasa(pintor, escena, tactil); clearInterval(reloj); gTapas = tapas(); marca = { t: 0, m: new T.Mesh(new T.RingGeometry(.1, .15, 32), new T.MeshBasicMaterial({ color: 0xc9a96e, transparent: true, toneMapped: false })) }; marca.m.rotation.x = -PI / 2; escena.add(marca.m);
  medir(); lente(); mirar(yo); await pintor.compileAsync(escena, cam); listo = true; performance.mark("listo"); vista.classList.add("listo"); pintarUI(); for (const [i, t] of [["e-guia", "Ver el recorrido guiado"], ["e-caminar", "Caminar por mi cuenta"]]) { $(i).disabled = false; $(i).textContent = t; } requestAnimationFrame(cuadro);
}
iniciar().catch(er => { console.error(er); vista.classList.remove("inicio"); $("entrada").hidden = true; $("error").hidden = false; for (const i of ["mini", "b-guia", "paradas"]) $(i).hidden = true; });
