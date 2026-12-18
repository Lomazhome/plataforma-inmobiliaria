// Análisis semanal de leads: supabase/functions/analisis-leads/analizar.js y api/consejos-leads.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { analizarSemana, inicioReloj, textoMinutos, mediana, htmlSemana, asunto, paraIA, consejosBase } from "../supabase/functions/analisis-leads/analizar.js";

const require = createRequire(import.meta.url);
const { depurar, leer } = require("../api/consejos-leads.js").interno;

const ANG = "a-1", FRA = "f-1";
const iso = (s) => new Date(s).toISOString();
const base = {
  desde: "2026-12-21", hasta: "2026-12-27",
  inicioMs: Date.parse("2026-12-21T05:00:00Z"), finMs: Date.parse("2026-12-28T05:00:00Z"), ahoraMs: Date.parse("2026-12-28T12:00:00Z"),
  nombres: { [ANG]: "Angélica", [FRA]: "Francy" },
};

test("el reloj de respuesta arranca a las 7 a. m. si el lead llega de noche", () => {
  // 10 p. m. en Bogotá = 03:00 UTC del día siguiente → arranca 7 a. m. (12:00 UTC).
  assert.equal(inicioReloj(Date.parse("2026-12-22T03:00:00Z")), Date.parse("2026-12-22T12:00:00Z"));
  // 5 a. m. Bogotá → 7 a. m. del mismo día.
  assert.equal(inicioReloj(Date.parse("2026-12-22T10:00:00Z")), Date.parse("2026-12-22T12:00:00Z"));
  // 3 p. m. Bogotá → se queda igual.
  assert.equal(inicioReloj(Date.parse("2026-12-22T20:00:00Z")), Date.parse("2026-12-22T20:00:00Z"));
});

test("textos de tiempo y mediana", () => {
  assert.equal(textoMinutos(25), "25 min");
  assert.equal(textoMinutos(90), "1,5 h");
  assert.equal(textoMinutos(60 * 48), "2 días");
  assert.equal(textoMinutos(null), "—");
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([1, 2, 3, 4]), 2.5);
  assert.equal(mediana([]), null);
});

test("cuenta leads, primera respuesta por asesor, fuentes y leads sin seguimiento", () => {
  const contactos = [
    // Llegó a las 10 a. m. y Angélica escribió a las 10:30.
    { id: "c1", nombre: "Ana Pérez", etapa: "cita", asesor_id: ANG, canal: "metrocuadrado", created_at: iso("2026-12-22T15:00:00Z") },
    // Llegó de noche (11 p. m.) y Francy escribió a las 8 a. m.: tarda 1 h, no 9.
    { id: "c2", nombre: "Beto", etapa: "contactado", asesor_id: FRA, canal: "fincaraiz", created_at: iso("2026-12-23T04:00:00Z"), proxima_fecha: "2026-12-30" },
    // Nadie le escribió: sin respuesta y sin seguimiento.
    { id: "c3", nombre: "Carla", etapa: "nuevo", asesor_id: ANG, canal: "metrocuadrado", created_at: iso("2026-12-22T16:00:00Z") },
    // Otra inmobiliaria, eliminada: no cuenta como sin respuesta.
    { id: "c4", nombre: "Inmo X", etapa: "perdido", motivo_perdida: "Descartado: otra inmobiliaria", canal: "metrocuadrado", created_at: iso("2026-12-24T15:00:00Z"), updated_at: iso("2026-12-24T16:00:00Z") },
    // De antes del CRM: no se cuenta.
    { id: "c0", nombre: "Viejo", etapa: "nuevo", canal: "metrocuadrado", created_at: iso("2026-12-10T15:00:00Z") },
  ];
  const actividades = [
    { contacto_id: "c1", usuario_id: ANG, tipo: "whatsapp", created_at: iso("2026-12-22T15:30:00Z") },
    { contacto_id: "c1", usuario_id: ANG, tipo: "etapa", created_at: iso("2026-12-26T15:30:00Z") },
    { contacto_id: "c2", usuario_id: FRA, tipo: "whatsapp", created_at: iso("2026-12-23T13:00:00Z") },
    { contacto_id: "c3", usuario_id: null, tipo: "sistema", created_at: iso("2026-12-22T16:00:00Z") },
  ];
  const citas = [{ asesor_id: ANG, estado: "Programada", fecha_hora: iso("2026-12-26T16:00:00Z") }, { asesor_id: ANG, estado: "Cancelada", fecha_hora: iso("2026-12-26T18:00:00Z") }];
  const seguimientos = [{ contacto_id: "c1", fecha: "2026-12-26", hecho: false, omitido: false }];
  const a = analizarSemana({ ...base, contactos, actividades, citas, seguimientos, anterior: { leads: 2, sin_seguimiento: 0, citas: 0, mediana_min: 120 } });

  assert.equal(a.leads, 4);
  assert.equal(a.descartados, 1);
  assert.equal(a.respondidos, 2);
  assert.equal(a.sin_respuesta, 1);
  assert.equal(a.en_una_hora, 2);
  assert.equal(a.mediana_min, 45);
  assert.equal(a.citas, 1);
  const ang = a.por_asesor.find((x) => x.nombre === "Angélica");
  const fra = a.por_asesor.find((x) => x.nombre === "Francy");
  assert.equal(ang.leads, 2); assert.equal(ang.respondidos, 1); assert.equal(ang.mediana_min, 30); assert.equal(ang.citas, 1);
  assert.equal(ang.atrasados, 1);
  assert.equal(fra.mediana_min, 60);
  const metro = a.por_fuente.find((f) => f.fuente === "Metrocuadrado");
  assert.deepEqual([metro.leads, metro.respondidos, metro.cita, metro.descartados], [3, 1, 1, 1]);
  // c3 nunca recibió mensaje; c1 tiene un mensaje atrasado y nada desde el 26 (2 días): no entra.
  assert.deepEqual(a.lista_sin_seguimiento.map((s) => s.nombre), ["Carla"]);
  assert.equal(a.lista_sin_seguimiento[0].nunca, true);
  assert.equal(a.perdidos[0].motivo, "Descartado: otra inmobiliaria");
  assert.equal(a.anterior.leads, 2);
  assert.ok(a.consejos.some((c) => /sin primer mensaje/.test(c)));
});

test("a la IA solo van números y nombres del equipo", () => {
  const a = analizarSemana({ ...base, contactos: [{ id: "c1", nombre: "Ana Secreta", telefono: "3001234567", etapa: "nuevo", asesor_id: ANG, canal: "metrocuadrado", created_at: iso("2026-12-22T15:00:00Z") }], actividades: [] });
  const txt = JSON.stringify(paraIA(a));
  assert.ok(!/Ana Secreta|3001234567|c1/.test(txt));
  assert.ok(/Angélica/.test(txt));
});

test("correo: asunto, comparación con la semana anterior y enlaces a la ficha", () => {
  const a = analizarSemana({ ...base, contactos: [{ id: "c9", nombre: "Dora Ruiz", etapa: "nuevo", asesor_id: ANG, canal: "fincaraiz", created_at: iso("2026-12-22T15:00:00Z") }], actividades: [], anterior: { leads: 3, sin_seguimiento: 0 } });
  assert.equal(asunto(a), "Leads de la semana: 1 nuevo, 1 sin seguimiento");
  const h = htmlSemana(a, { consejos: ["Escribir a <b>todos</b>"], loBueno: "Buen ritmo", conIA: true });
  assert.ok(h.includes("contactos.html?id=c9"));
  assert.ok(h.includes("Dora"));
  assert.ok(!h.includes("Ruiz"));
  assert.ok(h.includes("menos que la semana pasada: 3"));
  assert.ok(h.includes("Escribir a &lt;b&gt;todos&lt;/b&gt;"));
  assert.ok(h.includes("no recibe nombres ni teléfonos"));
  assert.equal(asunto(analizarSemana({ ...base, contactos: [], actividades: [] })), "Leads de la semana: no llegaron leads nuevos");
});

test("consejos por reglas cuando la IA no responde", () => {
  const c = consejosBase({ sin_respuesta: 0, respondidos: 4, mediana_min: 200, sin_seguimiento: 2, mensajes_atrasados: 1, por_fuente: [{ fuente: "Finca Raíz", leads: 6, descartados: 0, cita: 0 }] });
  assert.equal(c.length, 4);
  assert.ok(/3,3 h/.test(c[0]));
});

test("consejos-leads: limpia lo que devuelve la IA", () => {
  assert.deepEqual(depurar({ consejos: ["  uno ", "", "dos", "tres", "cuatro", "cinco"], lo_bueno: " bien " }), { consejos: ["uno", "dos", "tres", "cuatro"], lo_bueno: "bien" });
  assert.equal(leer({ content: [{ type: "text", text: "hola" }] }), null);
  assert.deepEqual(leer({ content: [{ type: "tool_use", name: "consejos_semana", input: { consejos: ["a"], lo_bueno: "" } }] }), { consejos: ["a"], lo_bueno: "" });
});
