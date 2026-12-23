// Tablero por etapas y descarga a Excel de Contactos (idea que Salomón vio en un video, 23 dic 2026).
// Se prueban las funciones tal como están dentro de contactos.html, con un DOM mínimo de mentira.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { leer } from "./utilidades.mjs";

const html = leer("contactos.html");
function bloque(desde, hasta){ const i = html.indexOf(desde), j = html.indexOf(hasta, i); assert.ok(i > 0 && j > i, "falta " + desde); return html.slice(i, j); }
const codigo = [
  bloque("const ETAPAS=[", "const FUENTES="),
  bloque("const FUENTES=", "const CONSENT_VERSION="),
  bloque("const CANALES=", "\n"),
  bloque("/* ---------- TABLERO", "function verAntiguos(){")
].join("\n");

function entorno(contactos, rol){
  const els = {};
  const el = (id) => els[id] || (els[id] = { innerHTML: "", hidden: false, style: {}, classList: { toggle(){}, add(){}, remove(){} } });
  const ctx = {
    C: contactos, yo: { rol: rol }, filtroEtapa: "activos", uid: "u1", EMB: null, cur: null,
    $: el, esc: (s) => String(s == null ? "" : s).replace(/</g, "&lt;"),
    tipoDe: (c) => ({ n: c.tipo === "propietario" ? "Propietario" : "Comprador", c: "#fff" }),
    etapaDe: (c) => ctx.ETAPAS.find((e) => e.k === c.etapa),
    activo: (c) => c.etapa !== "cerrado" && c.etapa !== "perdido",
    filtrados: () => contactos.filter((c) => ctx.filtroEtapa === "__todas" || (ctx.filtroEtapa === "activos" ? ctx.activo(c) : c.etapa === ctx.filtroEtapa)),
    urgencia: () => 0, propTitulo: (id) => id ? "Apto Mazurén" : "", nombreUsuario: () => "Angélica",
    tel10: (t) => String(t || "").replace(/[^0-9]/g, "").replace(/^57(?=\d{10}$)/, ""), bogotaDia: (iso) => String(iso).slice(0, 10),
    diasHasta: () => 0, fechaCorta: (x) => x, hoyISO: () => "2026-12-23", primerNombre: (s) => s.split(" ")[0], toast(){},
    buscar: (id) => contactos.find((c) => c.id === id), console
  };
  vm.createContext(ctx);
  vm.runInContext(codigo.replace(/^const /gm, "var "), ctx);
  return { ctx, el };
}

const base = [
  { id: "a", nombre: "Bibiana Forero", tipo: "comprador", etapa: "nuevo", telefono: "+57 300 111 2233", created_at: "2026-12-23T15:00:00Z", propiedad_id: 7, consent_at: "x" },
  { id: "b", nombre: "Oscar Correa", tipo: "comprador", etapa: "cita", telefono: "3001112244", created_at: "2026-12-22T15:00:00Z" },
  { id: "c", nombre: "=HYPERLINK(\"x\")", tipo: "propietario", etapa: "perdido", created_at: "2026-10-01T15:00:00Z", updated_at: "2026-10-02T15:00:00Z" }
];

test("el tablero tiene una columna por etapa, con su número, y oculta cerrados y perdidos de hace más de un mes", () => {
  const { ctx, el } = entorno(base, 1);
  ctx.pintarTablero();
  const h = el("tablero").innerHTML;
  assert.equal((h.match(/class="bcol"/g) || []).length, 8);
  assert.match(h, /data-k="nuevo"[\s\S]*Bibiana Forero/);
  assert.match(h, /data-k="cita"[\s\S]*Oscar Correa/);
  assert.doesNotMatch(h, /HYPERLINK/, "el perdido de octubre no sale");
  assert.match(h, /draggable="true"/);
  assert.equal(ctx.filtroEtapa, "activos", "el filtro de etapa de la lista queda como estaba");
});

test("soltar una tarjeta en Perdido o Cerrado abre la pregunta del motivo o del precio, no cambia de una vez", async () => {
  const { ctx } = entorno(base, 1);
  let pedido = null, actualizado = false;
  ctx.cambiarEtapa = (k) => { pedido = k; };
  ctx.sb = { from: () => ({ update: () => ({ eq: async () => { actualizado = true; return {}; } }) }) };
  ctx.cargarTodo = async () => {};
  const ev = (id) => ({ preventDefault(){}, dataTransfer: { getData: () => id } });
  await ctx.soltarEn(ev("a"), { dataset: { k: "perdido" }, classList: { remove(){} } });
  assert.equal(pedido, "perdido"); assert.equal(actualizado, false); assert.equal(ctx.cur.id, "a");
  await ctx.soltarEn(ev("a"), { dataset: { k: "contactado" }, classList: { remove(){} } });
  assert.equal(actualizado, true);
});

test("Excel: solo Salomón (admin) y Angélica (coordinadora) pueden descargar", () => {
  assert.equal(entorno(base, 1).ctx.puedeExportar(), true);
  assert.equal(entorno(base, 4).ctx.puedeExportar(), true);
  assert.equal(entorno(base, 6).ctx.puedeExportar(), false);
  assert.equal(entorno(base, 2).ctx.puedeExportar(), false);
});

test("Excel: encabezados en español, separado por punto y coma, y sin fórmulas peligrosas", () => {
  const { ctx } = entorno(base, 1);
  const csv = ctx.filasExcel(base);
  const lineas = csv.split("\r\n");
  assert.equal(lineas.length, 4);
  assert.equal(lineas[0], "Nombre;Teléfono;Correo;Tipo;Etapa;Asesor;Inmueble;Llegó por;Fecha de llegada;Próxima acción;Fecha próxima acción;Autorizó datos");
  assert.match(lineas[1], /^Bibiana Forero;3001112233;;Comprador;Nuevo;/);
  assert.match(lineas[1], /;Sí$/);
  assert.match(lineas[3], /^"'=HYPERLINK\(""x""\)"/, "una celda que empieza con = no se vuelve fórmula");
});
