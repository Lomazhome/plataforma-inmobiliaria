import test from "node:test"; import assert from "node:assert/strict"; import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("../editor/lomaz-reel-motor.js");
const base = () => R.armar({ nombre: "x", gancho: "Mira esta luz", estilo: {}, clips: [
  { id: "h", nombre: "hablo", rol: "habla", dur: 12, frases: [{ a: 0.5, b: 5.5, texto: "Esta sala tiene seis metros de altura, y se nota." }, { a: 7, b: 11, texto: "Te muestro de dónde sale tanta luz" }] },
  { id: "s", nombre: "IMG_1", rol: "apoyo", dur: 6, letrero: "Sala" }, { id: "l", nombre: "ventanal", rol: "apoyo", dur: 5, letrero: "" }, { id: "t", nombre: "IMG_9", rol: "apoyo", dur: 4, letrero: "Terraza" }] });
test("oír: separa dos frases y quita el silencio", () => {
  const hz = 16000, x = new Float32Array(hz * 6); for (let i = 0; i < x.length; i++) { const t = i / hz; x[i] = ((t > 1 && t < 2.5) || (t > 4 && t < 5)) ? Math.sin(i * 0.3) * 0.2 : (Math.random() - .5) * 0.002; }
  const f = R.oir(x, hz); assert.equal(f.length, 2); assert.ok(Math.abs(f[0].a - .94) < .05 && Math.abs(f[0].b - 2.62) < .06);
  assert.deepEqual(R.oir(new Float32Array(hz), hz), []);
});
test("armar: el diálogo queda completo, él sale 1 segundo y luego se ve el espacio que nombra", () => {
  const p = base(), v = R.voces(p); assert.deepEqual(v.map(x => [x.a, x.b]), [[0.5, 5.5], [7, 11]]);
  const q = R.planos(p); assert.ok(q[0].habla && q[0].fin >= 1); assert.equal(q[1].clip, "s"); assert.ok(q.some(x => x.clip === "l")); assert.equal(q.at(-1).clip, "t");
  for (let i = 1; i < q.length; i++) assert.ok(Math.abs(q[i].ini - q[i - 1].fin) < 0.01, "sin huecos");
  assert.ok(p.tomas[1].zoom > 1);
});
test("solo tomas: van con el pulso de la música y no pasan de 50 segundos", () => {
  const p = R.armar({ estilo: {}, clips: Array.from({ length: 30 }, (_, i) => ({ id: "c" + i, nombre: "a", rol: "apoyo", dur: 8 })) });
  assert.ok(R.duracion(p) <= 50); const d = p.tomas[0].b - p.tomas[0].a; assert.ok(Math.abs(d / (60 / 128) - Math.round(d / (60 / 128))) < .01);
});
test("subtítulos: cortos, en orden y sin montarse", () => { const s = R.subtitulos(base()); assert.ok(s.length > 3); s.forEach((x, i) => { assert.ok(x.t.length <= 30, x.t); if (i) assert.ok(x.ini >= s[i - 1].fin - .001); }); });
test("guion: corrige las palabras y respeta el tiempo", () => {
  const f = R.conGuion([{ a: 0, b: 2, texto: "la chimenea agaz" }, { a: 3, b: 5, texto: "esta en grata mira" }], "La chimenea a gas está en Gratamira");
  assert.equal(f[0].texto, "La chimenea a gas"); assert.equal(f[1].texto, "está en Gratamira");
  assert.equal(R.conGuion([{ a: 0, b: 2, texto: "hola a todos" }], "un texto que no tiene nada que ver con eso")[0].texto, "hola a todos");
});
const casos = [["haz el gancho más grande", p => p.estilo.gancho > 1], ["agranda el título", p => p.estilo.gancho > 1], ["cambia el gancho a «Así entra la luz»", p => p.gancho === "Así entra la luz"], ["que el gancho diga: Seis metros de altura", p => p.gancho === "Seis metros de altura"],
  ["baja la música", p => p.estilo.musicaVol < .5], ["sin música", p => !p.estilo.musica], ["quita los subtítulos", p => !p.estilo.subs], ["subtítulos más grandes", p => p.estilo.sub > 1], ["pon los subtítulos en el centro", p => p.estilo.subPos === "centro"],
  ["quita la toma 2", p => R.planos(p)[1].clip !== "s"], ["quita la terraza", p => !R.planos(p).some(x => x.clip === "t")], ["mueve la terraza al principio", p => R.planos(p)[0].clip === "t"], ["cambia seis por 6", p => /tiene 6 metros/.test(p.tomas[0].texto)],
  ["acorta la última toma 1 segundo", p => R.planos(p).at(-1).fin - R.planos(p).at(-1).ini < 1.6], ["el cierre de 3 segundos", p => p.estilo.cierre === 3], ["haz el gancho más grande y baja la música", p => p.estilo.gancho > 1 && p.estilo.musicaVol < .5], ["acerca la toma 1", p => p.tomas[0].zoom > 1], ["sube la voz", p => p.estilo.voz > 1], ["hazlo más rápido", p => p.estilo.toma < 2.5]];
for (const [t, ok] of casos) test("corrección: " + t, () => { const p = base(), antes = JSON.stringify(p), r = R.ordenar(p, t); assert.ok(r && r.proyecto, "no la entendió"); assert.ok(ok(r.proyecto), r.dicho); assert.equal(JSON.stringify(p), antes, "no toca el original"); });
test("lo que no entiende no lo inventa", () => { for (const t of ["hazlo más emotivo", "que se parezca al video de la mansión", "ponle un efecto de brillo al logo", "", "la luz se ve amarilla"]) assert.equal(R.ordenar(base(), t), null, t); assert.ok(R.ordenar(base(), "quita la toma 40").error); assert.ok(R.ordenar(base(), "acorta la toma 1").error); });
test("lo que manda Claude solo cambia la receta", () => {
  const p = base(), q = R.aceptar(p, { gancho: "Nuevo", estilo: { gancho: 99, raro: 1, musica: "x" }, clips: [], tomas: [{ clip: "h", a: 0.5, b: 99, texto: "hola" }, { clip: "ajeno", a: 0, b: 1 }] });
  assert.equal(q.estilo.gancho, 2.2); assert.equal(q.estilo.raro, undefined); assert.equal(q.estilo.musica, true); assert.equal(q.tomas.length, 1); assert.equal(q.tomas[0].b, 12); assert.equal(q.clips.length, 4); assert.equal(R.aceptar(p, { tomas: [{ clip: "no" }] }), null);
});
test("revisión: avisa Century 21, torre y duración", () => { const p = base(); p.gancho = "Century 21 torre 3"; const m = R.revisar(p).filter(x => !x.ok).map(x => x.t).join(); assert.match(m, /Century 21/); assert.match(m, /torre/); });
test("referencias: mide el ritmo", () => { const d = new Array(100).fill(.01); d[19] = d[39] = d[59] = d[79] = .5; const r = R.ritmo(d, .1); assert.equal(r.cortes, 4); assert.ok(Math.abs(r.toma - 2.02) < .05); assert.equal(R.gusto([{ ritmo: { toma: .8 } }]), 2); });
test("si repitió la frase, queda la última toma", () => {
  const f = R.repetidas([{ texto: "La luz no llega solo por la luz" }, { texto: "La luz no llega solo por los ventanales" }, { texto: "La sala tiene 6 metros" }]); assert.deepEqual(f.map(x => x.fuera), [true, false, false]);
});
