// Base de datos y portales de mentira para las pruebas: no publica avisos ni toca Supabase.

import assert from "node:assert/strict";
import { createRequire } from "node:module";

const P = createRequire(import.meta.url)("../lomaz-par.js");
export const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

// ---------- Supabase y portales simulados ----------
export function mundo(op = {}) {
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
  m.sb = { supabaseKey: "llave", auth: { getSession: async () => ({ data: { session: { access_token: "sesion", user: { id: "asesor", email: "asesor@ejemplo.co" } } } }), getUser: async () => ({ data: { user: { id: "asesor" } } }) }, from: (t) => new Consulta(t), rpc: async () => ({ data: "ticket", error: null }) };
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
        const a = { listing_id: uuid(m.fr.length + 1), id: c.propiedad.id, oferta: c.propiedad.tipo_operacion, precio: c.propiedad.precio, estado: "PENDING", urls: JSON.stringify(c.propiedad.fotos) };
        m.fr.push(a);
        const task = uuid(500 + m.fr.length);
        m.tareasFR[task] = { status: "COMPLETED", content: [{ listing_id: a.listing_id, fr_property_id: 194000000 + m.fr.length }] };
        r = op.frLento ? { ok: false, status: "en_proceso", task_id: task } : { ok: true, status: "publicado", listing_id: a.listing_id, task_id: task };
      } else if (c.accion === "activar") { hallar().estado = "ACTIVE"; r = { ok: true, status: "activado" }; }
      else if (c.accion === "cambiar_estado") { hallar().estado = { INACTIVE: "DISABLED", DELETED: "DELETED" }[c.estado]; r = { ok: true, status: "activado" }; }
      // Como el portal real: las fotos que ya están cargadas no se pueden volver a enviar.
      else if (c.accion === "actualizar" && !c.omitir_fotos && JSON.stringify(c.propiedad.fotos) === hallar().urls) r = { ok: false, status: "error", msg: "multimedia repetida" };
      else if (c.accion === "actualizar") { if (!c.omitir_fotos) hallar().urls = JSON.stringify(c.propiedad.fotos); Object.assign(hallar(), { precio: c.propiedad.precio, fotos: !c.omitir_fotos }); r = { ok: true, status: "actualizado" }; }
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
  m.Reloj = class extends Real { constructor(...a) { super(...(a.length ? a : [(reloj += 1000)])); } };
  m.conReloj = async (fn) => { globalThis.Date = m.Reloj; try { return await fn(); } finally { globalThis.Date = Real; } };
  return m;
}
