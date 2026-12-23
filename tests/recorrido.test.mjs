// Recorrido de cada lead y «¿Descartable?» (lomaz-recorrido.js), que usa seguimiento.html.
// No llaman a Supabase: usan filas como las que lee la página.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { leer } from "./utilidades.mjs";

const require = createRequire(import.meta.url);
const R = require("../lomaz-recorrido.js");

const AHORA = Date.parse("2027-02-01T15:00:00Z");
const HACE = (dias, horas = 0) => new Date(AHORA - dias * 86400000 - horas * 3600000).toISOString();
const FECHA = (dias) => R.ymd(new Date(AHORA + dias * 86400000).toISOString());
const lead = (o) => Object.assign({ id: "c1", nombre: "Ana Pérez", tipo: "comprador", etapa: "contactado", created_at: HACE(30), fuente: "portal", canal: "metrocuadrado" }, o);
const vacio = { acts: [], segs: [], citas: [], convs: [], msgs: [] };
const con = (o) => Object.assign({}, vacio, o);
const escrito = { acts: [{ contacto_id: "c1", tipo: "whatsapp", usuario_id: "u1", texto: "Envió mensaje de WhatsApp (día 0)", created_at: HACE(29) }] };

test("las reglas están arriba como constantes: 21 días descartable, 10 en riesgo", () => {
  assert.equal(R.DIAS_DESCARTABLE, 21);
  assert.equal(R.DIAS_EN_RIESGO, 10);
  assert.equal(R.INICIO_CRM, "2026-12-17T05:00:00Z");
});

test("descartable: sin respuesta 21 días o más y sin nada pendiente, con la razón en una frase", () => {
  const e = R.evaluar(lead(), con(escrito), AHORA);
  assert.equal(e.estado, "descartable");
  assert.equal(e.razon, "Llegó hace 30 días, no ha vuelto a dar señales y no tiene seguimiento pendiente.");
  const conMensaje = con({ acts: escrito.acts, convs: [{ id: "v1", contacto_id: "c1" }], msgs: [{ conversacion_id: "v1", direccion: "entrada", created_at: HACE(23) }] });
  const e2 = R.evaluar(lead(), conMensaje, AHORA);
  assert.equal(e2.estado, "descartable");
  assert.equal(e2.razon, "Sin respuesta del cliente hace 23 días y sin seguimiento pendiente.");
  assert.equal(e2.dias, 23);
});

test("un seguimiento pendiente o atrasado no deja descartarlo: queda en riesgo y dice qué sigue", () => {
  const futuro = R.evaluar(lead(), con({ acts: escrito.acts, segs: [{ dia: 30, fecha: FECHA(2), hecho: false, omitido: false }] }), AHORA);
  assert.equal(futuro.estado, "en_riesgo");
  assert.match(futuro.razon, /queda un seguimiento: mensaje del día 30 el /);
  const atras = R.evaluar(lead(), con({ acts: escrito.acts, segs: [{ dia: 14, fecha: FECHA(-16), hecho: false, omitido: false }] }), AHORA);
  assert.equal(atras.estado, "en_riesgo");
  assert.match(atras.razon, /seguimiento atrasado: mensaje del día 14 \(atrasado desde el /);
  // Los omitidos y los hechos no cuentan como pendientes
  const listos = R.evaluar(lead(), con({ acts: escrito.acts, segs: [{ dia: 1, fecha: FECHA(-29), hecho: true, hecho_at: HACE(29) }, { dia: 3, fecha: FECHA(-27), omitido: true }] }), AHORA);
  assert.equal(listos.estado, "descartable");
  // La próxima acción también cuenta
  const accion = R.evaluar(lead({ proxima_accion: "Llamarlo", proxima_fecha: FECHA(1) }), con(escrito), AHORA);
  assert.equal(accion.estado, "en_riesgo");
});

test("en riesgo desde 10 días; activo antes", () => {
  const msgs = (d) => con({ acts: escrito.acts, convs: [{ id: "v1" }], msgs: [{ conversacion_id: "v1", direccion: "entrada", created_at: HACE(d) }] });
  assert.equal(R.evaluar(lead(), msgs(12), AHORA).estado, "en_riesgo");
  assert.equal(R.evaluar(lead(), msgs(12), AHORA).razon, "Sin respuesta del cliente hace 12 días.");
  const a = R.evaluar(lead(), msgs(3), AHORA);
  assert.equal(a.estado, "activo");
  assert.equal(a.razon, "El cliente escribió por WhatsApp hace 3 días.");
});

test("en visita o negociación nunca se sugiere descartar; solo en riesgo", () => {
  for(const etapa of ["cita", "propuesta", "activo", "oferta"]){
    const e = R.evaluar(lead({ etapa }), con(escrito), AHORA);
    assert.equal(e.estado, "en_riesgo", etapa);
    assert.match(e.razon, /no da señales hace 30 días y no tiene próximo paso\.$/);
  }
  // Pasar a cita es una señal del cliente
  const act = { tipo: "etapa", usuario_id: "u1", texto: "Pasó de contactado a cita", created_at: HACE(2) };
  assert.equal(R.evaluar(lead({ etapa: "cita" }), con({ acts: [act] }), AHORA).estado, "activo");
});

test("perdido, eliminado y cerrado", () => {
  assert.deepEqual([R.evaluar(lead({ etapa: "perdido", motivo_perdida: "Descartado: Otra inmobiliaria" }), vacio, AHORA).estado, R.evaluar(lead({ etapa: "perdido", motivo_perdida: "Descartado: Otra inmobiliaria" }), vacio, AHORA).razon],
    ["perdido", "Ya se eliminó: Otra inmobiliaria."]);
  assert.equal(R.evaluar(lead({ etapa: "perdido", motivo_perdida: "Precio" }), vacio, AHORA).razon, "Se marcó como perdido: Precio.");
  assert.equal(R.evaluar(lead({ etapa: "cerrado" }), vacio, AHORA).estado, "cerrado");
});

test("a quien nadie le ha escrito no se le sugiere descartar", () => {
  const e = R.evaluar(lead({ etapa: "nuevo" }), vacio, AHORA);
  assert.equal(e.estado, "en_riesgo");
  assert.equal(e.razon, "Nadie le ha escrito todavía (llegó hace 30 días).");
  assert.equal(R.evaluar(lead({ etapa: "nuevo", created_at: HACE(1) }), vacio, AHORA).estado, "activo");
  // Si Lomi ya le contestó por WhatsApp, sí cuenta como escrito
  const lomi = con({ convs: [{ id: "v1" }], msgs: [{ conversacion_id: "v1", direccion: "entrada", created_at: HACE(25) }, { conversacion_id: "v1", direccion: "salida", herramienta_usada: "buscar_inmuebles", created_at: HACE(25) }] });
  assert.equal(R.evaluar(lead({ etapa: "nuevo" }), lomi, AHORA).estado, "descartable");
  // La línea «Llegó por …» que escribe el sistema con el usuario que lo creó no cuenta como escrito
  assert.equal(R.evaluar(lead({ etapa: "nuevo" }), con({ acts: [{ tipo: "sistema", usuario_id: "u1", texto: "Llegó por manual", created_at: HACE(30) }] }), AHORA).razon, "Nadie le ha escrito todavía (llegó hace 30 días).");
});

test("señales del cliente: volvió a escribir, cita, autorización", () => {
  const vol = { tipo: "sistema", usuario_id: null, texto: "Volvió a contactarnos por formulario_portada: hola", created_at: HACE(4) };
  const e = R.evaluar(lead(), con({ acts: [vol].concat(escrito.acts) }), AHORA);
  assert.equal(e.estado, "activo");
  assert.equal(e.razon, "El cliente volvió a escribir hace 4 días.");
  assert.equal(R.evaluar(lead({ consent_at: HACE(5) }), con(escrito), AHORA).estado, "activo");
  // Una cita futura es un próximo paso, no una señal todavía
  const futura = R.evaluar(lead(), con({ acts: escrito.acts, citas: [{ fecha_hora: HACE(-2), titulo: "Visita apto" }] }), AHORA);
  assert.equal(futura.estado, "en_riesgo");
  assert.match(futura.razon, /queda un seguimiento: cita «Visita apto» el /);
});

test("recorrido: llegada, asignación, Lomi, traspaso al equipo, seguimientos, etapas y lo que sigue, en orden", () => {
  const c = lead({ etapa: "cita", asesor_id: "u2", propiedad_id: "45", mensaje: "Me interesa el apto", primer_mensaje: "Hola, Ana. Gracias por tu interés.", created_at: HACE(10), proxima_accion: "Confirmar visita", proxima_fecha: FECHA(1) });
  const d = {
    acts: [
      { tipo: "sistema", usuario_id: null, texto: "Llegó por metrocuadrado", created_at: HACE(10) },
      { tipo: "sistema", usuario_id: "u1", texto: "Cambió el responsable", datos: { de: null, a: "u2" }, created_at: HACE(9, 20) },
      { tipo: "whatsapp", usuario_id: "u2", texto: "Envió mensaje de WhatsApp (día 0)", created_at: HACE(9, 19) },
      { tipo: "etapa", usuario_id: "u2", texto: "Pasó de nuevo a contactado", datos: { de: "nuevo", a: "contactado" }, created_at: HACE(9, 19) },
      { tipo: "nota", usuario_id: "u2", texto: "<i class=lzi data-i=telefono></i> Llamé", created_at: HACE(5) },
      { tipo: "etapa", usuario_id: "u2", texto: "Pasó de contactado a cita", created_at: HACE(2) }
    ],
    segs: [
      { dia: 0, fecha: FECHA(-10), hecho: true, hecho_at: HACE(9, 19), hecho_por: "u2" },
      { dia: 1, fecha: FECHA(-9), omitido: true },
      { dia: 14, fecha: FECHA(4), hecho: false, omitido: false }
    ],
    citas: [{ fecha_hora: HACE(-3), titulo: "Visita apto 45" }],
    convs: [{ id: "v1", atendido_por: "humano", motivo_humano: "visita" }],
    msgs: [
      { conversacion_id: "v1", direccion: "entrada", contenido: "Hola", created_at: HACE(8) },
      { conversacion_id: "v1", direccion: "salida", herramienta_usada: "detalle_inmueble", created_at: HACE(8) },
      { conversacion_id: "v1", direccion: "salida", herramienta_usada: "pasar_a_humano", created_at: HACE(7) },
      { conversacion_id: "v1", direccion: "salida", herramienta_usada: "equipo:u2", created_at: HACE(6) },
      { conversacion_id: "v1", direccion: "entrada", contenido: "¿El sábado se puede?", created_at: HACE(2) }
    ]
  };
  const r = R.recorrido(c, d, { ahora: AHORA, usuarios: { u1: "Salomón Torres", u2: "Angélica Vargas" }, propTitulo: (id) => id === "45" ? "Apto en Suba" : "", fuente: () => "Metrocuadrado" });
  const titulos = r.eventos.map((e) => e.titulo);
  assert.deepEqual(titulos, [
    "Llegó por Metrocuadrado",
    "Lo asignaron a Angélica Vargas",
    "Se le envió el mensaje del día 0",
    "Pasó de Nuevo a Contactado",
    "Mensaje del día 1 omitido",
    "Empezó a escribir por WhatsApp",
    "Lomi le contestó",
    "Lomi lo pasó al equipo",
    "El equipo le escribió por la Bandeja",
    "Llamé",
    "Último mensaje del cliente",
    "Pasó de Contactado a Cita"
  ]);
  const llegada = r.eventos[0];
  assert.match(llegada.detalle, /Inmueble: Apto en Suba/);
  assert.match(llegada.detalle, /Escribió: «Me interesa el apto»/);
  assert.match(llegada.detalle, /Primer mensaje preparado/);
  assert.equal(r.eventos.find((e) => e.k === "traspaso").detalle, "Motivo: quiere agendar una visita");
  assert.equal(r.eventos.find((e) => e.titulo === "Mensaje del día 1 omitido").sinFecha, true);
  assert.equal(r.eventos.find((e) => e.k === "equipo" && e.titulo.startsWith("El equipo")).quien, "Angélica Vargas");
  // Lo que sigue: la próxima acción, la cita y el seguimiento pendiente, por fecha
  assert.deepEqual(r.siguiente.map((s) => s.tipo), ["accion", "cita", "seguimiento"]);
  assert.equal(r.etapa.nombre, "Cita");
  assert.equal(r.evaluacion.estado, "activo");
});

test("recorrido: lo que no tiene fecha sale sin fecha y no se inventa nada", () => {
  const r = R.recorrido(lead({ etapa: "propuesta", asesor_id: "u2" }), vacio, { ahora: AHORA, usuarios: { u2: "Angélica" } });
  assert.deepEqual(r.eventos.map((e) => [e.titulo, !!e.sinFecha]), [["Llegó por metrocuadrado", false], ["Lo lleva Angélica", true], ["Está en Propuesta", true]]);
  const cerrado = R.recorrido(lead({ etapa: "cerrado", cerrado_at: HACE(1), precio_final: 2500000 }), vacio, { ahora: AHORA });
  assert.equal(cerrado.eventos.pop().titulo, "Negocio cerrado");
  assert.deepEqual(cerrado.siguiente, []);
  const elim = R.recorrido(lead({ etapa: "perdido", motivo_perdida: "Descartado: Otra inmobiliaria · colegaje" }), vacio, { ahora: AHORA });
  const fin = elim.eventos.pop();
  assert.equal(fin.titulo, "Se eliminó el lead");
  assert.equal(fin.detalle, "Motivo: Otra inmobiliaria · colegaje");
  assert.equal(fin.sinFecha, true);
});

test("etapa alcanzada: un perdido conserva hasta dónde llegó", () => {
  const acts = [{ tipo: "etapa", texto: "Pasó de cita a oferta", created_at: HACE(5) }, { tipo: "perdida", datos: { de: "oferta", a: "perdido" }, created_at: HACE(2) }];
  assert.equal(R.etapaAlcanzada(lead({ etapa: "perdido" }), con({ acts })), "oferta");
  assert.equal(R.etapaAlcanzada(lead({ etapa: "contactado" }), con({ citas: [{ fecha_hora: HACE(1) }] })), "cita");
});

test("venta o arriendo: del contacto, si no del inmueble, si no de su tipo", () => {
  assert.equal(R.negocioDe({ negocio: "ambos" }, { tipo_operacion: "venta" }), "ambos");
  assert.equal(R.negocioDe({}, { tipo_operacion: "Arriendo" }), "arriendo");
  assert.equal(R.negocioDe({}, { tipo_negocio: "venta" }), "venta");
  assert.equal(R.negocioDe({ tipo: "inquilino" }, null), "arriendo");
  assert.equal(R.negocioDe({ tipo: "comprador" }, null), "venta");
  assert.equal(R.negocioDe({ tipo: "propietario" }, null), "");
});

test("filtros combinados y números por estado", () => {
  const C = [
    lead({ id: "a", asesor_id: "u1", propiedad_id: "1", negocio: "arriendo", created_at: "2027-01-10T15:00:00Z", telefono: "3001234567" }),
    lead({ id: "b", nombre: "Bernardo Gómez", asesor_id: "u2", propiedad_id: "2", negocio: "venta", created_at: "2027-01-20T15:00:00Z" }),
    lead({ id: "c", nombre: "Camila Ñúñez", asesor_id: null, propiedad_id: null, negocio: "ambos", etapa: "cita", created_at: "2027-01-31T04:00:00Z" })
  ];
  const evals = { a: { estado: "descartable" }, b: { estado: "activo" }, c: { estado: "en_riesgo" } };
  const ctx = { evals, inmueblesDe: (c) => c.id === "b" ? ["2", "1"] : [c.propiedad_id] };
  const ids = (f) => R.filtrar(C, f, ctx).map((c) => c.id);
  assert.deepEqual(ids({ inmueble: "1" }), ["a", "b"]);
  assert.deepEqual(ids({ inmueble: "ninguno" }), ["c"]);
  assert.deepEqual(ids({ asesor: "ninguno" }), ["c"]);
  assert.deepEqual(ids({ negocio: "arriendo" }), ["a", "c"]);
  assert.deepEqual(ids({ etapa: "cita" }), ["c"]);
  assert.deepEqual(ids({ estado: "descartable" }), ["a"]);
  assert.deepEqual(ids({ texto: "nunez" }), ["c"]);
  assert.deepEqual(ids({ texto: "300 123" }), ["a"]);
  // Fechas en hora de Bogotá: el 31 ene 04:00 UTC es el 30 ene en Colombia
  assert.deepEqual(ids({ desde: "2027-01-15", hasta: "2027-01-30" }), ["b", "c"]);
  assert.deepEqual(ids({ negocio: "venta", asesor: "u2", inmueble: "1" }), ["b"]);
  assert.deepEqual(R.conteoEstados(C, { estado: "activo" }, ctx), { total: 3, activo: 1, en_riesgo: 1, descartable: 1, perdido: 0, cerrado: 0 });
});

test("por inmueble: interesados, etapas, estados y última actividad; los propietarios no cuentan", () => {
  const C = [
    lead({ id: "a", propiedad_id: "1", etapa: "contactado", asesor_id: "u1" }),
    lead({ id: "b", propiedad_id: "1", etapa: "cita", asesor_id: "u1" }),
    lead({ id: "c", propiedad_id: null, etapa: "nuevo" }),
    lead({ id: "d", tipo: "propietario", propiedad_id: "1" })
  ];
  const evals = { a: { estado: "descartable", ultimaCliente: { at: HACE(25) } }, b: { estado: "activo", ultimaCliente: { at: HACE(1) } }, c: { estado: "activo" }, d: { estado: "activo" } };
  const filas = R.porInmueble(C, {}, { evals, ahora: AHORA });
  assert.equal(filas.length, 2);
  assert.equal(filas[0].id, "1");
  assert.equal(filas[0].leads, 2);
  assert.deepEqual(filas[0].etapas, { contactado: 1, cita: 1 });
  assert.equal(filas[0].estados.descartable, 1);
  assert.equal(filas[0].ultima, HACE(1));
  assert.deepEqual(filas[0].asesores, { u1: 2 });
  assert.equal(filas[1].id, "ninguno");
});

test("la página de seguimiento existe, carga el módulo, respeta el 17 dic y está en el menú", () => {
  const html = leer("seguimiento.html");
  assert.match(html, /<script src="lomaz-recorrido\.js"><\/script>/);
  assert.match(html, /const R=LomazRecorrido;/);
  assert.match(html, /\.gte\('created_at',\s*R\.INICIO_CRM\)/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /lomaz-admin-nav\.js/);
  // Solo escribe los botones de un clic del asesor (una línea en el historial y la etapa); no borra nada
  assert.doesNotMatch(html, /\.(delete|upsert)\(/);
  assert.equal((html.match(/\.(insert|update)\(/g) || []).length, 2);
  assert.match(html, /from\('contacto_actividades'\)\.insert\(/);
  assert.match(leer("lomaz-admin-nav.js"), /seguimiento\.html/);
  assert.match(leer("dashboard.html"), /href="seguimiento\.html"/);
  assert.match(leer("contactos.html"), /seguimiento\.html/);
});
