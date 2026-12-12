// «Venta y arriendo»: un formulario, dos registros y un aviso por negocio en cada portal.
// Todo con base de datos y portales simulados: no publica avisos ni toca Supabase.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const P = createRequire(import.meta.url)("../lomaz-par.js");
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const GRUPO = uuid(999);
const COMUN = { tipo_operacion: "venta_y_arriendo", tipo_negocio: "venta_y_arriendo", tipo_propiedad: "apartamento", titulo: "Apartamento en venta en Cedritos", descripcion: "Vista a los cerros.", precio: 590000000, precio_admin: 400000, fotos: ["https://f/1.jpg", "https://f/2.jpg", "https://f/3.jpg"], estado: "activa", asesor_id: "asesor", metro_city_id: 1 };
const DATOS = () => P.datosPar(COMUN, { precioVenta: 590000000, canon: 3500000, tituloVenta: COMUN.titulo, tituloArriendo: "", descripcionArriendo: "", adminArriendo: 350000 });

// ---------- Supabase y portales simulados ----------
function mundo(op = {}) {
  let reloj = Date.parse("2026-12-12T12:00:00Z"), n = 100;
  const m = { propiedades: [], publicaciones_portales: [], fr: [], mc: [], tareasFR: {}, txMC: {}, llamadas: [], fallar: op.fallar || (() => null) };
  class Consulta {
    constructor(t) { this.t = t; this.f = []; this.que = "select"; }
    select() { this.devuelve = true; return this; }
    insert(d) { this.que = "insert"; this.d = [].concat(d); return this; }
    update(d) { this.que = "update"; this.d = d; return this; }
    eq(c, v) { this.f.push((x) => String(x[c]) === String(v)); return this; }
    not(c) { this.f.push((x) => x[c] != null); return this; }
    single() { this.uno = true; return this; }
    then(ok, mal) { return Promise.resolve(this.correr()).then(ok, mal); }
    correr() {
      const error = m.fallar("bd", this.t, this.que, this.d);
      if (error) return { data: null, error: { message: error } };
      let r;
      if (this.que === "insert") {
        if (this.t === "propiedades") for (const x of this.d) {
          assert.ok(["venta", "arriendo"].includes(x.tipo_operacion), "la base solo admite venta o arriendo");
          if (m.propiedades.some((y) => y.grupo_negocio === x.grupo_negocio && y.tipo_operacion === x.tipo_operacion)) return { data: null, error: { message: "duplicate key value violates unique constraint propiedades_grupo_negocio_unico" } };
        }
        r = this.d.map((x) => Object.assign({ id: ++n }, structuredClone(x)));
        m[this.t].push(...r);
      } else {
        r = m[this.t].filter((x) => this.f.every((f) => f(x)));
        if (this.que === "update") r.forEach((x) => Object.assign(x, structuredClone(this.d)));
      }
      r = structuredClone(r);
      return this.uno ? { data: r[0] || null, error: r[0] ? null : { message: "sin filas" } } : { data: r, error: null };
    }
  }
  m.sb = { from: (t) => new Consulta(t), rpc: async () => ({ data: "ticket", error: null }) };
  const fila = (id) => m.propiedades.find((x) => x.id === id);
  m.llamar = async (ruta, c) => {
    m.llamadas.push({ ruta, c: structuredClone(c) });
    const f = m.fallar("portal", ruta, c);
    if (f === "sin_red") throw new TypeError("Failed to fetch");
    if (f && f !== "se_pierde") return f;
    let r;
    if (ruta === "publicar-en-fincaraiz") {
      const hallar = () => m.fr.find((x) => x.listing_id === c.listing_id);
      if (!c.accion) {
        const a = { listing_id: uuid(m.fr.length + 1), id: c.propiedad.id, oferta: c.propiedad.tipo_operacion, precio: c.propiedad.precio, estado: "PENDING" };
        m.fr.push(a);
        const task = uuid(500 + m.fr.length);
        m.tareasFR[task] = { status: "COMPLETED", content: [{ listing_id: a.listing_id, fr_property_id: 194000000 + m.fr.length }] };
        r = op.frLento ? { ok: false, status: "en_proceso", task_id: task } : { ok: true, status: "publicado", listing_id: a.listing_id, task_id: task };
      } else if (c.accion === "activar") { hallar().estado = "ACTIVE"; r = { ok: true, status: "activado" }; }
      else if (c.accion === "cambiar_estado") { hallar().estado = { INACTIVE: "DISABLED", DELETED: "DELETED" }[c.estado]; r = { ok: true, status: "activado" }; }
      else if (c.accion === "actualizar") { Object.assign(hallar(), { precio: c.propiedad.precio, fotos: !c.omitir_fotos }); r = { ok: true, status: "actualizado" }; }
      else if (c.accion === "consultar_task") r = { ok: true, task: m.tareasFR[c.task_id] };
      r = { status: 200, json: r };
    } else {
      const p = fila(c.propertyId), tipo = ruta.split("/")[1];
      if (tipo === "publish") {
        const a = { codigo: "20387-M" + (m.mc.length + 1), id: p.id, oferta: p.tipo_operacion, precio: p.precio, estado: "publicado" };
        m.mc.push(a);
        const tx = "tx-" + m.mc.length;
        m.txMC[tx] = { resourceId: a.codigo };
        Object.assign(p, { metro_transaction_id: tx, metro_realestate_id: op.mcLento ? p.metro_realestate_id || null : a.codigo, metro_status: "publicado" });
        r = { status: 200, json: { ok: true, status: 200, transactionId: tx, realEstateId: op.mcLento ? null : a.codigo, mensajes: [] } };
      } else if (tipo === "update") { m.mc.find((x) => x.codigo === p.metro_realestate_id).precio = p.precio; r = { status: 200, json: { status: 200 } }; }
      else if (tipo === "unpublish") { m.mc.find((x) => x.codigo === p.metro_realestate_id).estado = "fuera"; p.metro_status = "despublicado"; r = { status: 200, json: { status: 200 } }; }
      else if (tipo === "status") r = { status: 200, json: m.txMC[ruta.split("/")[2]] || {} };
    }
    if (f === "se_pierde") throw new TypeError("Failed to fetch"); // el portal sí recibió el aviso
    return r;
  };
  m.motor = P.crearMotor({ sb: m.sb, llamar: m.llamar, usuario: { id: "asesor", email: "asesor@ejemplo.co" } });
  // Cada anotación con una fecha posterior a la anterior, como en la vida real.
  const Real = Date;
  m.conReloj = async (fn) => { globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [(reloj += 1000)])); } }; try { return await fn(); } finally { globalThis.Date = Real; } };
  return m;
}
const DOS = ["fincaraiz", "metrocuadrado"];
const tareas = (par, portales = DOS, accion = "publicar", opciones = {}) => portales.flatMap((portal) => ["venta", "arriendo"].map((negocio) => ({ id: par[negocio].id, negocio, portal, accion, opciones })));
const resumen = (l) => l.map((x) => [x.oferta, x.precio, x.estado]);
async function publicado(op) {
  const m = mundo(op);
  const par = await m.motor.crearPar(DATOS(), GRUPO);
  const res = await m.conReloj(() => m.motor.ejecutar(tareas(par)));
  return { m, par, res, hacer: (t) => m.conReloj(() => m.motor.ejecutar(t)), leerPar: () => m.motor.leerPar(GRUPO) };
}

// ---------- Reglas ----------
test("los precios se leen y se muestran con formato colombiano", () => {
  assert.equal(P.leerPrecio("$1.250.000.000 COP".replace(" COP", "")), 1250000000);
  assert.equal(P.leerPrecio("590,000,000.00"), 590000000);
  assert.equal(P.leerPrecio(3500000), 3500000);
  assert.equal(P.leerPrecio(""), 0);
  assert.equal(P.formatoPrecio(1250000000), "1.250.000.000");
  assert.equal(P.formatoPrecio(0), "");
});

test("el precio de venta y el canon son obligatorios y no pueden estar cambiados", () => {
  assert.match(P.validarPrecios(0, 3500000), /precio de venta/);
  assert.match(P.validarPrecios(590000000, 0), /canon/);
  assert.match(P.validarPrecios(3500000, 590000000), /cambiados/);
  assert.match(P.validarPrecios(590000000, 3500), /100\.000/);
  assert.equal(P.validarPrecios(590000000, 3500000), "");
});

test("el título de arriendo se propone a partir del de venta", () => {
  assert.equal(P.tituloPara("Apartamento en venta en Cedritos", "arriendo"), "Apartamento en arriendo en Cedritos");
  assert.equal(P.tituloPara("SE VENDE BODEGA EN SUBA", "arriendo"), "SE ARRIENDA BODEGA EN SUBA");
  assert.equal(P.tituloPara("Venta de casa en Usaquén", "arriendo"), "Arriendo de casa en Usaquén");
  assert.equal(P.tituloPara("Apartamento en Rosales", "arriendo"), "Apartamento en Rosales en arriendo");
  assert.equal(P.tituloPara("Oficina en venta y arriendo en Chicó", "arriendo"), "Oficina en arriendo en Chicó");
  assert.equal(P.tituloPara("", "arriendo"), "");
});

test("se arman dos registros, cada uno con su negocio y su precio", () => {
  const d = DATOS();
  assert.deepEqual([d.venta.tipo_operacion, d.venta.tipo_negocio, d.venta.precio], ["venta", "venta", 590000000]);
  assert.deepEqual([d.arriendo.tipo_operacion, d.arriendo.tipo_negocio, d.arriendo.precio], ["arriendo", "arriendo", 3500000]);
  assert.equal(d.arriendo.titulo, "Apartamento en arriendo en Cedritos");
  assert.equal(d.arriendo.descripcion, COMUN.descripcion);
  assert.deepEqual(d.arriendo.fotos, d.venta.fotos);
});

test("administración y crédito van con el negocio que les corresponde", () => {
  const comun = { ...COMUN, acepta_creditos: true }, base = { precioVenta: 590000000, canon: 3500000 };
  const aparte = P.datosPar(comun, { ...base, adminArriendo: 350000 });
  assert.deepEqual([aparte.venta.precio_admin, aparte.arriendo.precio_admin], [400000, 350000]);
  assert.deepEqual([aparte.venta.acepta_creditos, aparte.arriendo.acepta_creditos], [true, false]);
  assert.equal(P.datosPar(comun, { ...base, adminArriendo: 350000, adminIncluida: true }).arriendo.precio_admin, 0);
});

test("el formulario tiene un bloque de venta y otro de arriendo, y lo común se pide una vez", () => {
  const html = leer("agregar-propiedad.html");
  const bloque = (id) => html.slice(html.indexOf('id="' + id + '"'), html.indexOf("</fieldset>", html.indexOf('id="' + id + '"')));
  for (const c of ["precio_venta", "admin_venta"]) assert.ok(bloque("bloqueVenta").includes('id="' + c + '"'), c);
  for (const c of ["canon_arriendo", "admin_arriendo", "admin_incluida", "titulo_arriendo", "descripcion_arriendo"]) assert.ok(bloque("bloqueArriendo").includes('id="' + c + '"'), c);
  for (const c of ["titulo", "descripcion", "m2_construccion", "ciudad", "fotos_url", "acepta_credito"]) assert.equal(html.split('id="' + c + '"').length - 1, 1, c);
});

test("vender cierra el arriendo; arrendar pausa la venta; pausar aplica a los dos", () => {
  assert.deepEqual(P.estadosPar("vendida"), { venta: "vendida", arriendo: "cerrada" });
  assert.deepEqual(P.estadosPar("arrendada"), { venta: "pausada", arriendo: "arrendada" });
  assert.deepEqual(P.estadosPar("pausada"), { venta: "pausada", arriendo: "pausada" });
  assert.deepEqual(P.estadosTarjeta("activa", "venta", "arrendada"), { venta: "activa" }); // no revive el arriendo
  assert.equal(P.estadoConjunto("pausada", "arrendada"), "arrendada");
  assert.equal(P.estadoConjunto("vendida", "cerrada"), "vendida");
});

// ---------- Crear ----------
test("una sola orden crea dos registros y cuatro avisos con su tipo y su precio", async () => {
  const { m, res, leerPar } = await publicado();
  assert.equal(m.propiedades.length, 2);
  assert.equal(res.length, 4);
  assert.ok(res.every((r) => r.ok), JSON.stringify(res));
  assert.deepEqual(resumen(m.fr), [["venta", 590000000, "ACTIVE"], ["arriendo", 3500000, "ACTIVE"]]);
  assert.deepEqual(resumen(m.mc), [["venta", 590000000, "publicado"], ["arriendo", 3500000, "publicado"]]);
  const avisos = (await m.motor.avisosDe(await leerPar())).filter((a) => a.portal !== "proppit");
  assert.ok(avisos.every((a) => P.activo(a.estado)));
  for (const p of m.propiedades) assert.deepEqual(p.publicado_portales.map((x) => x.portal).sort(), DOS); // ningún portal pisa la anotación del otro
});

test("guardar dos veces el mismo formulario no repite registros", async () => {
  const m = mundo();
  const uno = await m.motor.crearPar(DATOS(), GRUPO), dos = await m.motor.crearPar(DATOS(), GRUPO);
  assert.equal(m.propiedades.length, 2);
  assert.equal(uno.venta.id, dos.venta.id);
});

test("sin la columna nueva en la base, no guarda nada y lo explica", async () => {
  const m = mundo({ fallar: (d, t, q) => d === "bd" && t === "propiedades" && q === "insert" ? "Could not find the 'grupo_negocio' column of 'propiedades' in the schema cache" : null });
  await assert.rejects(m.motor.crearPar(DATOS(), GRUPO), /Falta activar «Venta y arriendo»/);
  assert.equal(m.propiedades.length, 0);
});

// ---------- Fallas y reintentos ----------
test("si falla uno de los cuatro, los otros siguen y al reintentar solo se crea el que falta", async () => {
  let falla = true;
  const { m, par, res, hacer } = await publicado({ fallar: (d, ruta, c) => falla && d === "portal" && ruta === "publicar-en-fincaraiz" && !c.accion && c.propiedad.tipo_operacion === "arriendo" ? { status: 200, json: { ok: false, status: "error", msg: "La cuenta no tiene cupos" } } : null });
  const malas = res.filter((r) => !r.ok);
  assert.deepEqual(malas.map((r) => [r.portal, r.negocio]), [["fincaraiz", "arriendo"]]);
  assert.match(malas[0].mensaje, /cupos/);
  assert.equal(m.mc.length, 2);
  falla = false;
  const otra = await hacer(tareas(par)); // reintenta los cuatro a propósito
  assert.ok(otra.every((r) => r.ok));
  assert.equal(m.fr.length, 2);
  assert.equal(m.mc.length, 2);
});

test("un rechazo de Metrocuadrado se muestra y se puede volver a enviar", async () => {
  let rechaza = true;
  const op = { fallar: (d, ruta, c) => {
    if (d !== "portal" || !rechaza || ruta !== "metrocuadrado-integracion/publish") return null;
    const p = op.m.propiedades.find((x) => x.id === c.propertyId);
    if (p.tipo_operacion !== "venta") return null;
    Object.assign(p, { metro_transaction_id: "tx-mala", metro_status: "publicado" });
    op.m.txMC["tx-mala"] = { code: 400, messageList: [{ message: "Sector inválido" }] };
    return { status: 200, json: { ok: true, transactionId: "tx-mala", realEstateId: null, mensajes: ["Sector inválido", "Metrocuadrado rechazo la transaccion (code 400)."] } };
  } };
  const m = (op.m = mundo(op)), par = await m.motor.crearPar(DATOS(), GRUPO);
  const t = tareas(par, ["metrocuadrado"]);
  const res = await m.conReloj(() => m.motor.ejecutar(t));
  assert.deepEqual(res.map((r) => r.ok), [false, true]);
  assert.match(res[0].mensaje, /Sector inválido/);
  rechaza = false;
  assert.ok((await m.conReloj(() => m.motor.ejecutar(t))).every((r) => r.ok));
  assert.deepEqual(resumen(m.mc).map((x) => x[0]).sort(), ["arriendo", "venta"]);
});

test("si el aviso se creó pero no se activó, el reintento lo activa sin crear otro", async () => {
  let falla = true;
  const { m, par, res, hacer } = await publicado({ fallar: (d, ruta, c) => falla && d === "portal" && c.accion === "activar" ? { status: 200, json: { ok: false, status: "error", msg: "Sin cupos" } } : null });
  assert.equal(res.filter((r) => r.portal === "fincaraiz" && !r.ok).length, 2);
  falla = false;
  assert.ok((await hacer(tareas(par, ["fincaraiz"]))).every((r) => r.ok));
  assert.deepEqual(resumen(m.fr), [["venta", 590000000, "ACTIVE"], ["arriendo", 3500000, "ACTIVE"]]);
});

for (const portal of DOS) test("si se pierde la respuesta de " + portal + ", nunca crea otro aviso por su cuenta", async () => {
  let pierde = true;
  const esCrear = (ruta, c) => portal === "fincaraiz" ? ruta === "publicar-en-fincaraiz" && !c.accion : ruta.endsWith("/publish");
  const { m, par, res, hacer } = await publicado({ fallar: (d, ruta, c) => pierde && d === "portal" && esCrear(ruta, c) ? "se_pierde" : null });
  const lista = () => (portal === "fincaraiz" ? m.fr : m.mc);
  assert.ok(res.filter((r) => r.portal === portal).every((r) => !r.ok && r.estado === "enviando" && /revísalo/.test(r.mensaje)));
  pierde = false;
  const otra = await hacer(tareas(par, [portal]));
  assert.equal(lista().length, 2); // sigue habiendo dos
  if (portal === "metrocuadrado") assert.ok(otra.every((r) => r.ok)); // Metrocuadrado sí deja consultar la transacción
  else {
    assert.ok(otra.every((r) => !r.ok));
    await hacer(tareas(par, [portal], "publicar", { forzar: true })); // la persona confirmó que no existe
    assert.equal(lista().length, 4);
  }
});

test("si no se puede anotar el envío, el aviso no sale", async () => {
  const { m, res } = await publicado({ fallar: (d, t) => d === "bd" && t === "publicaciones_portales" ? "sin permiso" : null });
  assert.ok(res.every((r) => !r.ok));
  assert.equal(m.fr.length + m.mc.length, 0);
});

test("los avisos en proceso se revisan sin duplicarlos", async () => {
  const { m, par, res, hacer } = await publicado({ frLento: true, mcLento: true });
  assert.ok(res.every((r) => r.estado === "en_proceso"));
  assert.ok((await hacer(tareas(par))).every((r) => r.ok));
  assert.deepEqual([m.fr.length, m.mc.length], [2, 2]);
  assert.ok(m.propiedades.every((p) => p.metro_realestate_id));
});

test("tras un rechazo, un reenvío sin respuesta tampoco se repite solo", async () => {
  let paso = "rechaza";
  const op = { fallar: (d, ruta, c) => {
    if (d !== "portal" || ruta !== "metrocuadrado-integracion/publish") return null;
    if (paso === "pierde") return "sin_red"; // la función no alcanzó a guardar la transacción nueva
    if (paso !== "rechaza") return null;
    Object.assign(op.m.propiedades.find((x) => x.id === c.propertyId), { metro_transaction_id: "tx-mala", metro_status: "publicado" });
    op.m.txMC["tx-mala"] = { code: 400 };
    return { status: 200, json: { ok: true, transactionId: "tx-mala", mensajes: ["Metrocuadrado rechazo la transaccion (code 400)."] } };
  } };
  const m = (op.m = mundo(op)), par = await m.motor.crearPar(DATOS(), GRUPO), t = [tareas(par, ["metrocuadrado"])[0]];
  const enviar = async () => (await m.conReloj(() => m.motor.ejecutar(t)))[0];
  assert.equal((await enviar()).estado, "error");
  paso = "pierde";
  assert.equal((await enviar()).estado, "enviando");
  paso = "bien";
  assert.equal((await enviar()).estado, "enviando");
  assert.equal(m.mc.length, 0);
});

test("con el código del aviso guardado, reintentar no depende de consultar la tarea", async () => {
  let falla = true;
  const { m, par, hacer } = await publicado({ fallar: (d, ruta, c) => d !== "portal" ? null : falla && c.accion === "activar" ? { status: 200, json: { ok: false, msg: "Sin cupos" } } : c.accion === "consultar_task" ? "sin_red" : null });
  falla = false;
  assert.ok((await hacer(tareas(par, ["fincaraiz"]))).every((r) => r.ok));
  assert.equal(m.fr.length, 2);
});

// ---------- Editar, pausar, vender y arrendar ----------
test("al editar, cada aviso recibe su precio nuevo y no se crean avisos", async () => {
  const { m, hacer, leerPar } = await publicado();
  const d = DATOS();
  d.venta.precio = 570000000; d.arriendo.precio = 3300000;
  const par = await m.motor.guardarPar(await leerPar(), d);
  assert.ok((await hacer(tareas(par, DOS, "actualizar"))).every((r) => r.ok));
  for (const l of [m.fr, m.mc]) assert.deepEqual(l.map((x) => x.precio), [570000000, 3300000]);
  assert.ok(m.fr.every((x) => x.fotos === false)); // sin fotos nuevas no se reenvía la galería
});

test("arrendar pausa los cuatro avisos y la venta se puede reactivar sola", async () => {
  const { m, leerPar } = await publicado();
  const mover = async (negocio, nuevo) => {
    const par = await leerPar();
    const dichos = [];
    const cambio = await m.conReloj(() => P.cambiarEstadoTarjeta({ sb: m.sb, motor: m.motor, prop: { id: par[negocio].id, _grupo: GRUPO }, nuevo, confirmar: async (t) => { dichos.push(t); return true; }, avisar: (t) => dichos.push(t) }));
    return { cambio, dichos: dichos.join("\n") };
  };
  const a = await mover("arriendo", "arrendada");
  assert.deepEqual(m.propiedades.map((p) => p.estado), ["pausada", "arrendada"]);
  assert.deepEqual(m.fr.map((x) => x.estado), ["DISABLED", "DISABLED"]);
  assert.deepEqual(m.mc.map((x) => x.estado), ["fuera", "fuera"]);
  assert.match(a.dichos, /Finca Raíz · venta/);

  const b = await mover("venta", "activa");
  assert.deepEqual(Object.values(b.cambio), ["activa"]);
  assert.deepEqual(m.propiedades.map((p) => p.estado), ["activa", "arrendada"]);
  assert.deepEqual(m.fr.map((x) => x.estado), ["ACTIVE", "DISABLED"]);
  assert.equal(m.fr.length, 2);
  // En Metrocuadrado reactivar es volver a publicar ese mismo inmueble.
  assert.deepEqual(m.mc.filter((x) => x.estado === "publicado").map((x) => x.oferta), ["venta"]);
});

test("si la persona cancela, no cambia nada", async () => {
  const { m, leerPar } = await publicado();
  const par = await leerPar();
  assert.equal(await P.cambiarEstadoTarjeta({ sb: m.sb, motor: m.motor, prop: { id: par.venta.id, _grupo: GRUPO }, nuevo: "pausada", confirmar: async () => false, avisar() {} }), null);
  assert.deepEqual(m.propiedades.map((p) => p.estado), ["activa", "activa"]);
  assert.deepEqual(m.fr.map((x) => x.estado), ["ACTIVE", "ACTIVE"]);
});

test("no deja eliminar mientras haya avisos vivos, y los retirados no se reutilizan", async () => {
  const { m, hacer, leerPar } = await publicado();
  const par = await leerPar(), o = { sb: m.sb, motor: m.motor, prop: { id: par.venta.id, _grupo: GRUPO } };
  assert.equal((await P.revisarPar(o)).vivos.length, 4);
  assert.ok((await hacer(tareas(par, DOS, "retirar"))).every((r) => r.ok));
  const r = await P.revisarPar(o);
  assert.deepEqual([r.vivos.length, r.ids.length], [0, 2]);
  await hacer([tareas(par, ["fincaraiz"])[0]]);
  assert.equal(m.fr.length, 3); // un aviso retirado en Finca Raíz no revive: se crea uno nuevo
});

test("el aviso automático de Finca Raíz no deshace una pausa", () => {
  const prop = { publicado_portales: [{ portal: "fincaraiz", estado: "pausado", listing_id: uuid(1), fecha: "2026-12-12T12:00:00Z" }] };
  const webhook = [{ portal: "fincaraiz", estado: "publicado", mensaje: "Fincaraiz: integracion completada (listing " + uuid(1) + ")", url_publicacion: uuid(1), fecha: "2026-12-12T12:01:00Z" }];
  assert.equal(P.estadoAviso(prop, webhook, "fincaraiz").estado, "pausado");
  const enEspera = { publicado_portales: [{ portal: "fincaraiz", estado: "en_proceso", fecha: "2026-12-12T12:00:00Z" }] };
  const a = P.estadoAviso(enEspera, webhook, "fincaraiz");
  assert.deepEqual([a.estado, a.listing_id], ["publicado", uuid(1)]); // pero sí sirve para confirmar uno que faltaba
});

// ---------- Lo que ya existía ----------
test("los inmuebles de un solo negocio se guardan como siempre", () => {
  const html = leer("agregar-propiedad.html");
  for (const v of ["venta", "arriendo", "arriendo_temporal", "permuta", "venta_y_arriendo"]) assert.ok(html.includes('<option value="' + v + '">'), v);
  assert.ok(html.includes('insert([data]).select().single()'));
  assert.ok(!html.includes("grupo_negocio"), "el guardado de un solo negocio no usa la columna nueva");
});

test("si la columna nueva aún no existe, Mis propiedades sigue igual", async () => {
  const props = [{ id: 1 }, { id: 2 }];
  await P.marcarPares({ from: () => ({ select: () => ({ not: async () => ({ data: null, error: { message: "column does not exist" } }) }) }) }, props);
  assert.deepEqual(props, [{ id: 1 }, { id: 2 }]);
});

test("Finca Raíz solo recibe estados que su API conoce", () => {
  const f = leer("supabase/functions/publicar-en-fincaraiz/index.ts");
  const mapa = f.match(/const _EST: Record<string, string> = \{([^}]+)\}/)[1];
  const est = Object.fromEntries([...mapa.matchAll(/(\w+): "(\w+)"/g)].map((x) => [x[1], x[2]]));
  assert.equal(est.INACTIVE, "DISABLED");
  assert.ok(Object.values(est).every((v) => ["ACTIVE", "DISABLED", "DELETED"].includes(v)));
});

test("la base de datos impide dos ventas o dos arriendos en el mismo grupo", () => {
  const sql = leer("supabase/migrations/20261212_venta_y_arriendo.sql");
  assert.match(sql, /unique index if not exists \w+\s+on public\.propiedades \(grupo_negocio, tipo_operacion\) where grupo_negocio is not null/);
  assert.match(sql, /add column if not exists grupo_negocio uuid/);
});
