// Editar un inmueble de un solo negocio: Finca Raíz actualiza el aviso que ya existe en vez de crear otro.
// Corre el código real de agregar-propiedad.html con base de datos y portales simulados.

import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { leer } from "./utilidades.mjs";
import { mundo, uuid } from "./portales-simulados.mjs";

const ID = 7;
const FILA = { id: ID, tipo_operacion: "venta", titulo: "Casa", precio: 500000000, fotos: ["https://f/1.jpg", "https://f/2.jpg"], estado: "activa", publicado_portales: [] };
const html = leer("agregar-propiedad.html");
const bloqueDe = (marca) => {
  const i = html.lastIndexOf("<script>", html.indexOf(marca));
  return html.slice(i + 8, html.indexOf("</script>", i));
};
const fnSincronizar = html.slice(html.indexOf("async function sincronizarPortalesDePropiedad"), html.indexOf("window.sincronizarPortalesDePropiedad ="));

// marcado: casilla de Finca Raíz. existe: qué responde la persona cuando se le pregunta si el aviso ya existe.
function pagina({ fallar, fila = {}, historial = [], avisosFR = [], frLento, marcado = false, existe = true } = {}) {
  const m = mundo({ fallar, frLento });
  m.propiedades.push(Object.assign(structuredClone(FILA), structuredClone(fila)));
  m.publicaciones_portales.push(...historial.map((x) => ({ propiedad_id: ID, portal: "fincaraiz", mensaje: "", url_publicacion: "", fecha: "2026-11-01T12:00:00Z", ...x })));
  m.fr.push(...avisosFR.map((x) => ({ id: ID, oferta: "venta", precio: 1, estado: "ACTIVE", urls: JSON.stringify(FILA.fotos), ...x })));
  const p = { m, marcado, existe, auto: true, dichos: [], preguntas: [] };
  const documento = {
    readyState: "loading", addEventListener() {},
    getElementById: (id) => (id === "ch-fincaraiz" ? { checked: p.marcado } : id === "ch-metrocuadrado" ? { checked: !!p.marcadoMC } : null),
    createElement() {
      const e = { style: {}, addEventListener: (_t, fn) => { e.clic = fn; }, set textContent(v) { e.innerHTML = v; } };
      return e;
    },
    body: {
      appendChild(e) { // ventana de confirmación: responde la «persona»
        p.preguntas.push(e.innerHTML);
        const si = /Ya existe este aviso/.test(e.innerHTML) ? !p.existe : p.aprueba !== false;
        const b = { getAttribute: () => (si ? "1" : "0") };
        e.querySelectorAll = () => [{ checked: true, getAttribute: () => "fincaraiz" }];
        e.querySelector = () => null;
        setImmediate(() => e.clic({ target: { closest: () => b } }));
      },
      removeChild() {}
    }
  };
  const ctx = vm.createContext({
    document: documento, location: { search: "?id=" + ID }, URLSearchParams, setTimeout, btoa, console, Date: m.Reloj,
    localStorage: { getItem: () => (p.auto ? "1" : null), setItem() {} },
    showAlert: (t) => p.dichos.push(t),
    sb: m.sb,
    fetch: async (url, o) => { const r = await m.llamar(url.split("/functions/v1/")[1], JSON.parse(o.body)); return { status: r.status, json: async () => r.json }; }
  });
  ctx.window = ctx;
  ctx.publicarEnMetrocuadrado = async (id) => { const r = await m.llamar("metrocuadrado-integracion/publish", { propertyId: id }); return { ok: !!r.json.ok, msg: "Publicado en Metrocuadrado correctamente." }; };
  vm.runInContext(leer("lomaz-par.js"), ctx);
  vm.runInContext(fnSincronizar + "\nwindow.sincronizarPortalesDePropiedad = sincronizarPortalesDePropiedad;", ctx);
  vm.runInContext(bloqueDe("LoMaz Home - PORTALES dentro de la EDICION"), ctx);
  // Igual que el botón Guardar: primero la base, después los portales.
  p.guardar = async (cambios = {}) => {
    const antes = structuredClone(m.propiedades[0]), data = { ...antes, ...cambios };
    delete data.publicado_portales;
    Object.assign(m.propiedades[0], structuredClone(data));
    await ctx.lmzActualizarPortalesAlEditar(ID, data, antes);
    return p.dichos.at(-1);
  };
  p.accion = async (a, portal = "fincaraiz") => { p.auto = false; p.aprueba = false; await ctx.lmzActualizarPortalesAlEditar(ID, { ...m.propiedades[0], estado: "" }, m.propiedades[0]); p.m.llamadas.length = 0; p.aprueba = true; await ctx.lmzAccionPortal(portal, a); };
  p.enviados = (accion) => m.llamadas.filter((x) => x.ruta === "publicar-en-fincaraiz" && (accion ? x.c.accion === accion : !x.c.accion)).map((x) => x.c);
  p.ahora = () => m.propiedades[0].publicado_portales.find((x) => x.portal === "fincaraiz");
  return p;
}
const PUBLICADO = { avisosFR: [{ listing_id: uuid(1) }], historial: [{ estado: "activo", mensaje: "Aviso ACTIVO en Finca Raíz. listing_id " + uuid(1) + ", fr_property_id 192688158", url_publicacion: uuid(1) }] };

test("la página guarda lo que había antes y se lo pasa a los portales", () => {
  assert.ok(html.indexOf("var __antes = window.__EDIT_ROW") < html.indexOf("if(upd.data) window.__EDIT_ROW = upd.data"));
  assert.ok(html.includes("lmzActualizarPortalesAlEditar(EDIT_ID, data, __antes)"));
  assert.equal(html.split("window.publicarEnFincaraiz(").length - 1, 1, "solo el formulario de inmueble nuevo crea avisos directamente");
});

test("editar dos veces un inmueble publicado no crea avisos nuevos", async () => {
  const p = pagina(PUBLICADO);
  await p.guardar({ precio: 480000000 });
  const dicho = await p.guardar({ precio: 470000000 });
  assert.match(dicho, /Actualizado en: Finca Raíz/);
  assert.deepEqual(p.m.fr.map((x) => [x.listing_id, x.precio, x.estado]), [[uuid(1), 470000000, "ACTIVE"]]);
  assert.equal(p.enviados().length, 0);
  assert.deepEqual(p.enviados("actualizar").map((c) => [c.listing_id, c.omitir_fotos]), [[uuid(1), true], [uuid(1), true]]);
  assert.equal(p.ahora().property_id, "192688158"); // se conserva el código público
});

test("las fotos solo viajan cuando cambiaron", async () => {
  const p = pagina(PUBLICADO);
  await p.guardar({ fotos: ["https://f/2.jpg", "https://f/1.jpg"] }); // otro orden es otra portada
  await p.guardar({ precio: 1000000 });
  assert.deepEqual(p.enviados("actualizar").map((c) => c.omitir_fotos), [false, true]);
});

test("las fotos guardadas como texto no cuentan como cambio", async () => {
  const p = pagina({ ...PUBLICADO, fila: { fotos: JSON.stringify(FILA.fotos) } });
  await p.guardar({ fotos: FILA.fotos });
  assert.deepEqual(p.enviados("actualizar").map((c) => c.omitir_fotos), [true]);
});

test("si no se envió el cambio de fotos, la siguiente actualización las lleva", async () => {
  const p = pagina(PUBLICADO);
  p.auto = false; p.aprueba = false; // «Solo LoMaz Home»
  await p.guardar({ fotos: ["https://f/9.jpg"] });
  assert.equal(p.m.llamadas.length, 0);
  p.aprueba = true;
  await p.guardar({ precio: 1000000 });
  await p.guardar({ precio: 2000000 });
  assert.deepEqual(p.enviados("actualizar").map((c) => c.omitir_fotos), [false, true]);
});

test("si la actualización falla, guardar otra vez la repite sobre el mismo aviso", async () => {
  let falla = true;
  const p = pagina({ ...PUBLICADO, fallar: (d, r, c) => (falla && d === "portal" && c.accion === "actualizar" ? "sin_red" : null) });
  assert.match(await p.guardar({ fotos: ["https://f/9.jpg"] }), /Sin actualizar: Finca Raíz/);
  assert.equal(p.ahora().listing_id, uuid(1));
  falla = false;
  assert.match(await p.guardar({ precio: 1000000 }), /Actualizado en: Finca Raíz/);
  assert.equal(p.m.fr.length, 1);
  assert.equal(p.enviados().length, 0);
  assert.deepEqual(p.enviados("actualizar").map((c) => c.omitir_fotos), [false, false]);
});

test("sin aviso previo crea uno solo, y la siguiente edición lo actualiza", async () => {
  const p = pagina({ marcado: true });
  await p.guardar();
  await p.guardar({ precio: 1000000 });
  await p.guardar({ precio: 2000000 });
  assert.equal(p.enviados().length, 1);
  assert.deepEqual(p.m.fr.map((x) => [x.precio, x.estado]), [[2000000, "ACTIVE"]]);
});

test("sin marcar Finca Raíz, no se crea ningún aviso", async () => {
  const p = pagina();
  await p.guardar({ precio: 1000000 });
  assert.equal(p.m.llamadas.length, 0);
});

test("después de retirarlo se crea un aviso nuevo, solo si se marca Finca Raíz", async () => {
  const p = pagina(PUBLICADO);
  await p.accion("retirar");
  const alRetirar = p.m.fr[0].precio;
  assert.equal(p.m.fr[0].estado, "DELETED");
  await p.guardar({ precio: 1000000 });
  assert.equal(p.m.fr.length, 1);
  p.marcado = true;
  await p.guardar({ precio: 2000000 });
  await p.guardar({ precio: 3000000 });
  assert.deepEqual(p.m.fr.map((x) => [x.estado, x.precio]), [["DELETED", alRetirar], ["ACTIVE", 3000000]]);
});

test("el aviso automático de Finca Raíz no revive uno retirado", async () => {
  const p = pagina({ avisosFR: [{ listing_id: uuid(1), estado: "DELETED" }], fila: { publicado_portales: [{ portal: "fincaraiz", estado: "retirado", listing_id: uuid(1), fecha: "2026-11-02T12:00:00Z" }] },
    historial: [{ estado: "publicado", mensaje: "Fincaraiz: integracion completada (listing " + uuid(1) + ")", url_publicacion: uuid(1), fecha: "2026-11-02T12:01:00Z" }] });
  await p.guardar({ precio: 1000000 });
  assert.equal(p.m.llamadas.length, 0);
});

test("un aviso pausado no se toca; al marcar Finca Raíz se actualiza y se activa el mismo", async () => {
  const p = pagina(PUBLICADO);
  await p.accion("pausar");
  p.m.llamadas.length = 0;
  await p.guardar({ precio: 1000000 });
  assert.equal(p.m.llamadas.length, 0);
  await p.guardar({ fotos: ["https://f/9.jpg"] }); // se cambian mientras está pausado
  assert.equal(p.m.llamadas.length, 0);
  p.marcado = true;
  await p.guardar({ precio: 2000000 });
  assert.deepEqual(p.m.fr.map((x) => [x.listing_id, x.precio, x.estado, x.urls]), [[uuid(1), 2000000, "ACTIVE", '["https://f/9.jpg"]']]);
});

test("si Finca Raíz rechaza las fotos, igual recibe el precio y lo avisa", async () => {
  let rechaza = true;
  const p = pagina({ ...PUBLICADO, fallar: (d, r, c) => (rechaza && d === "portal" && c.accion === "actualizar" && !c.omitir_fotos ? { status: 200, json: { ok: false, status: "error", msg: "multimedia" } } : null) });
  assert.match(await p.guardar({ precio: 1000000, fotos: ["https://f/9.jpg"] }), /no aceptó las fotos/);
  assert.deepEqual(p.m.fr.map((x) => [x.precio, x.urls]), [[1000000, JSON.stringify(FILA.fotos)]]);
  rechaza = false;
  assert.match(await p.guardar({ precio: 2000000 }), /Actualizado en: Finca Raíz/);
  assert.deepEqual(p.m.fr.map((x) => [x.precio, x.urls]), [[2000000, '["https://f/9.jpg"]']]);
});

test("si solo se conoce la tarea de envío, encuentra el aviso aunque el último envío haya fallado", async () => {
  const p = pagina({ avisosFR: [{ listing_id: uuid(1) }], historial: [
    { estado: "publicado", mensaje: "Enviado a Finca Raíz. Task ID: " + uuid(501) + ". Activando automáticamente, revisa el registro." },
    { estado: "en_proceso", mensaje: " | Finca Raíz devolvio en_proceso (task " + uuid(502) + "). Usa el botón ACTIVAR", fecha: "2026-11-02T12:00:00Z" }] });
  p.m.tareasFR = { [uuid(501)]: { status: "COMPLETED", content: [{ listing_id: uuid(1), fr_property_id: 192688158 }] }, [uuid(502)]: { status: "ERROR", content: [{ status: "ERROR", error: { message: "repetido" } }] } };
  await p.guardar({ precio: 1000000 });
  assert.equal(p.enviados().length, 0);
  assert.deepEqual(p.m.fr.map((x) => [x.listing_id, x.precio]), [[uuid(1), 1000000]]);
});

test("si el último envío falló pero de uno anterior no se sabe, pregunta en vez de duplicar", async () => {
  const p = pagina({ avisosFR: [{ listing_id: uuid(1) }], historial: [
    { estado: "publicado", mensaje: "Enviado a Finca Raíz. Task ID: " + uuid(501) + "." },
    { estado: "en_proceso", mensaje: "Finca Raíz devolvio en_proceso (task " + uuid(502) + ").", fecha: "2026-11-02T12:00:00Z" }] });
  p.m.tareasFR = { [uuid(502)]: { status: "ERROR", content: [{ status: "ERROR" }] } }; // la 501 ya no existe en Finca Raíz
  await p.guardar({ precio: 1000000 });
  assert.equal(p.preguntas.length, 1);
  assert.equal(p.m.fr.length, 1);
});

test("si Finca Raíz aún está creando el aviso, espera y después envía los cambios con sus fotos", async () => {
  const p = pagina({ marcado: true, frLento: true });
  await p.guardar();
  assert.match(p.dichos.at(-1), /en proceso/);
  const [t] = Object.keys(p.m.tareasFR), lista = p.m.tareasFR[t];
  p.m.tareasFR[t] = { status: "PROCESSING" };
  assert.match(await p.guardar({ fotos: ["https://f/9.jpg"] }), /Guarda otra vez/);
  p.m.tareasFR[t] = lista;
  await p.guardar({ precio: 1000000 });
  assert.equal(p.m.fr.length, 1);
  assert.deepEqual([p.m.fr[0].precio, p.m.fr[0].fotos, p.m.fr[0].estado], [1000000, true, "ACTIVE"]);
});

test("si figura publicado pero no hay código, pregunta antes de crear otro", async () => {
  const p = pagina({ historial: [{ estado: "activo", mensaje: "Aviso ACTIVO en Finca Raíz." }] });
  await p.guardar({ precio: 1000000 });
  assert.equal(p.preguntas.length, 1);
  assert.equal(p.m.fr.length, 0);
  p.existe = false;
  await p.guardar({ precio: 1000000 });
  await p.guardar({ precio: 2000000 });
  assert.equal(p.enviados().length, 1);
  assert.equal(p.preguntas.length, 2);
});

test("si se pierde la respuesta al crear, no lo repite por su cuenta", async () => {
  let pierde = true;
  const p = pagina({ marcado: true, fallar: (d, r, c) => (pierde && d === "portal" && !c.accion ? "se_pierde" : null) });
  await p.guardar();
  assert.equal(p.preguntas.length, 0); // acaba de enviarse: todavía no tiene sentido decir que no existe
  pierde = false;
  await p.guardar();
  assert.equal(p.preguntas.length, 1);
  assert.equal(p.m.fr.length, 1);
});

test("si cambia de venta a arriendo, no manda el canon al aviso de venta", async () => {
  const p = pagina(PUBLICADO);
  assert.match(await p.guardar({ tipo_operacion: "arriendo", precio: 3500000 }), /Retíralo/);
  await p.guardar({ precio: 3600000 }); // insistir tampoco lo envía
  assert.equal(p.m.llamadas.length, 0);
  await p.guardar({ tipo_operacion: "venta", precio: 490000000 }); // volvió a venta
  assert.deepEqual(p.m.fr.map((x) => x.precio), [490000000]);

  const q = pagina(PUBLICADO);
  q.auto = false; q.aprueba = false;
  await q.guardar({ tipo_operacion: "arriendo", precio: 3500000 }); // no lo envió a portales
  q.auto = true;
  await q.guardar({ precio: 3600000 });
  assert.equal(q.m.llamadas.length, 0);
});

// ---------- Metrocuadrado: el último envío falló, pero el aviso existe (caso 21 Ángeles, 15/12/2026) ----------
function paginaMC(estadoMC = "publicado", codigo = "20387-M1") {
  const p = pagina({ fila: { metro_realestate_id: codigo, metro_status: estadoMC, metro_city_id: 1, metro_zone_id: 1, metro_sector_id: 1 },
    historial: [{ portal: "metrocuadrado", estado: "activo", mensaje: " | Publicado en Metrocuadrado correctamente. Código Metrocuadrado: 20387-M1", fecha: "2026-12-15T22:32:05.154Z" },
      { portal: "metrocuadrado", estado: "error", mensaje: " | No hay cupo disponible para publicar.", fecha: "2026-12-15T22:32:05.727Z" }] });
  if (codigo) p.m.mc.push({ codigo, id: ID, oferta: "venta", precio: 1, estado: estadoMC });
  p.marcadoMC = true;
  p.rutas = () => p.m.llamadas.map((x) => x.ruta);
  return p;
}

test("Metrocuadrado con el último envío en error actualiza el aviso que ya existe", async () => {
  const p = paginaMC();
  await p.guardar({ precio: 480000000 });
  assert.deepEqual(p.rutas(), ["metrocuadrado-integracion/update"]);
  assert.deepEqual(p.m.mc.map((x) => [x.codigo, x.precio]), [["20387-M1", 480000000]]);
});

test("«Reintentar» en Metrocuadrado también actualiza el aviso que ya existe", async () => {
  const p = paginaMC();
  await p.accion("reintentar", "metrocuadrado");
  assert.deepEqual(p.rutas(), ["metrocuadrado-integracion/update"]);
  assert.equal(p.m.mc.length, 1);
});

test("sin aviso, o con el aviso retirado, Metrocuadrado sí publica uno nuevo", async () => {
  for (const p of [paginaMC(undefined, null), paginaMC("despublicado")]) {
    await p.guardar();
    assert.deepEqual(p.rutas(), ["metrocuadrado-integracion/publish"]);
  }
});
