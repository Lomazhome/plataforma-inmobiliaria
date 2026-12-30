// Por dónde se puede caminar y cómo se dan los pasos. Sin dibujos, para poder probarlo aparte.
// Ejes en metros: x desde la puerta hacia la terraza, y desde el muro largo hacia la alcoba.
export const PASO = .55, ANDA = .9; // cada toque avanza un paso corto (m) a paso tranquilo (m/s)
export const ZONAS = [ // rectángulos libres [x0, x1, y0, y1], ya con distancia a muros y muebles
  [.25, 2.10, .20, .72], [.88, 2.10, .20, .80], [.88, 3.40, .75, .83], [.92, 1.36, .20, 2.36], [.76, 1.36, 2.04, 2.36], // entrada y cocina
  [1.19, 1.24, -1.30, .50], [1.19, 1.38, -1.30, -.62], [1.06, 1.38, -1.33, -1.05], // ropas
  [2.30, 3.40, .77, 3.08], [2.30, 5.97, 1.86, 1.94], [5.87, 5.97, .30, 5.02], [5.13, 5.97, 1.86, 3.88], [5.57, 5.97, 1.86, 5.02], [2.95, 4.00, 1.86, 3.99], [2.95, 5.97, 3.32, 3.88], // sala y comedor
  [2.46, 4.00, 3.90, 3.99], [2.46, 2.86, 3.96, 5.05], [2.50, 2.80, 3.96, 6.14], [1.05, 2.86, 4.68, 4.78], [1.05, 1.46, 4.34, 4.78], // pasillo y su baño
  [.28, 2.80, 5.86, 5.91], [2.49, 2.54, 5.86, 7.42], [.28, .60, 5.86, 7.45], [-.72, .60, 7.22, 7.43], // alcoba y vestier
  [-.50, .60, 5.86, 5.97], [-.50, -.20, 5.74, 5.97], [-.24, -.20, 5.25, 5.97]]; // baño de la alcoba
const R = .05, X0 = -.9, Y0 = -1.5, NX = 142, NY = 184;
export const dentro = (x, y, m = 1e-6) => ZONAS.some(z => x >= z[0] - m && x <= z[1] + m && y >= z[2] - m && y <= z[3] + m);
export function ajustar(x, y) { let m, md = 1e9; for (const [a, b, c, d] of ZONAS) { const px = Math.min(b, Math.max(a, x)), py = Math.min(d, Math.max(c, y)), q = (px - x) ** 2 + (py - y) ** 2; if (q < md) { md = q; m = [px, py]; } } return m; }
export function libre(a, b) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .03)); for (let i = 0; i <= n; i++) if (!dentro(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false; return true; }
const malla = new Uint8Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) malla[j * NX + i] = +dentro(X0 + i * R, Y0 + j * R);
const punto = k => [X0 + k % NX * R, Y0 + (k / NX | 0) * R];
function celda(p) { let m = 0, md = 1e9; const i0 = Math.round((p[0] - X0) / R), j0 = Math.round((p[1] - Y0) / R); for (let j = Math.max(0, j0 - 3); j <= Math.min(NY - 1, j0 + 3); j++) for (let i = Math.max(0, i0 - 3); i <= Math.min(NX - 1, i0 + 3); i++) { const k = j * NX + i; if (!malla[k]) continue; const q = punto(k), d = Math.hypot(q[0] - p[0], q[1] - p[1]) + (libre(p, q) ? 0 : 1); if (d < md) { md = d; m = k; } } return m; }
export function ruta(a, b) { // camino más corto que respeta muros y puertas
  if (libre(a, b)) return [a, b]; const A = celda(a), B = celda(b), D = new Float32Array(NX * NY).fill(1e9), de = new Int32Array(NX * NY).fill(-1), cubos = [[A]]; D[A] = 0;
  for (let c = 0; c < cubos.length && D[B] > c * R - R; c++) for (const k of cubos[c] || []) { if (D[k] < c * R - 1e-4) continue; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const q = k + dj * NX + di; if (!malla[q] || q === k) continue; const d = D[k] + R * Math.hypot(di, dj); if (d < D[q] - 1e-6) { D[q] = d; de[q] = k; const u = Math.max(c, Math.floor(d / R)); (cubos[u] ||= []).push(q); } } }
  const c = [b]; for (let k = B; k >= 0; k = de[k]) c.push(punto(k)); c.push(a); c.reverse();
  const r = [a]; let i = 0; while (i < c.length - 1) { let j = c.length - 1; while (j > i + 1 && !libre(c[i], c[j])) j--; r.push(c[j]); i = j; } return r;
}
export const largo = r => r.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - r[i][0], p[1] - r[i][1]), 0);
export function enRuta(r, d) { for (let i = 1; i < r.length; i++) { const l = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); if (d <= l || i === r.length - 1) { const t = l ? Math.min(1, d / l) : 1; return [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * t, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * t]; } d -= l; } return r[0]; }
export function tocar(yo, x, y, antes) { // un toque: un paso; toques seguidos alargan el camino, máximo tres pasos
  const r = ruta([yo.x, yo.y], ajustar(x, y)), t = largo(r); if (t < .1) return null; const falta = antes ? antes.hasta - antes.d : 0; return { r, d: 0, hasta: Math.min(t, falta + PASO, PASO * 3), v: antes ? antes.v : 0 };
}
export function andarPasos(yo, p, dt) { // arranca y frena suave; devuelve null al llegar
  const q = p.hasta - p.d; p.v = Math.min(p.v + 2.6 * dt, ANDA, Math.sqrt(3.2 * q) + .02); p.d = Math.min(p.hasta, p.d + p.v * dt); [yo.x, yo.y] = enRuta(p.r, p.d); return p.hasta - p.d < .004 ? null : p;
}
export function mover(yo, dx, dy) { // flechas y palanca: se desliza por los muros sin saltar de un cuarto a otro
  for (const [a, b] of [[dx, dy], [dx, 0], [0, dy]]) if (dentro(yo.x + a, yo.y + b)) { yo.x += a; yo.y += b; return; }
}
