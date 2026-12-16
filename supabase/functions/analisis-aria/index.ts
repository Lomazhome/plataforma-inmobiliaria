// Edge Function: analisis-aria
// Cada lunes manda por correo el análisis de la semana del chat ARIA de lomazhome.com: cuántas
// conversaciones hubo, cuántas personas dejaron sus datos, en qué pregunta se van, qué buscaban,
// qué preguntaron y qué no entendió ARIA. La semana es de lunes a domingo (los 7 días anteriores
// al día en que corre, hora de Bogotá).
//
// Seguridad: igual que resumen-seguimientos. Lee `contactos` con la llave de QUIEN LLAMA y solo la
// llave de servicio puede; con la llave pública no devuelve nada y aquí no se envía nada.
// Las conversaciones ya se guardan sin nombre, correo ni teléfono (api/aria-chat.js).
// Cuerpo opcional: { "simular": true } devuelve el análisis sin enviar nada.
//                  { "dias": 7 } cambia cuántos días mira (máximo 31).
//                  { "prueba": true } incluye lo de hoy y marca el asunto como [Prueba].
// Secretos: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM (ya existen).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { analizarSemana, htmlSemana, asunto, fechaEn } from "./analizar.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("RESEND_FROM") ?? Deno.env.get("FROM_EMAIL") ?? "LoMaz Home <noreply@lomazhome.com>";
const CORREO_DESTINO = "lomazhome@gmail.com";
const DIA = 86400000;

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const clave = req.headers.get("apikey") ?? auth.replace(/^Bearer\s+/i, "");
  if (!clave) return json({ error: "Sin permiso" }, 403);
  let simular = false, prueba = false, dias = 7;
  try {
    const c = await req.json();
    simular = c?.simular === true;
    prueba = c?.prueba === true;
    if (Number.isInteger(c?.dias) && c.dias >= 1 && c.dias <= 31) dias = c.dias;
  } catch (_e) { /* cuerpo vacío */ }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/contactos?select=id&limit=1`, { headers: { apikey: clave, Authorization: `Bearer ${clave}` } });
  const filas = r.ok ? await r.json() : [];
  if (!Array.isArray(filas) || !filas.length) return json({ error: "Sin permiso" }, 403);

  // Desde la medianoche de Bogotá de hace `dias` días hasta la medianoche de hoy.
  const hoy = fechaEn(new Date());
  const corte = Date.parse(hoy + "T05:00:00Z") + (prueba ? DIA : 0);
  const finIso = new Date(corte).toISOString();
  const inicioIso = new Date(corte - dias * DIA).toISOString();
  const desde = fechaEn(new Date(Date.parse(inicioIso) + 3600000));
  const hasta = fechaEn(new Date(Date.parse(finIso) - 3600000));

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
  const [convs, leads] = await Promise.all([
    sb.from("chat_conversaciones").select("messages,origen,creado_en").gte("creado_en", inicioIso).lt("creado_en", finIso).limit(5000),
    sb.from("contactos").select("id", { count: "exact", head: true }).eq("canal", "chat_aria").gte("created_at", inicioIso).lt("created_at", finIso),
  ]);
  if (convs.error) { console.error("analisis-aria:", convs.error.message); return json({ error: "No se pudieron leer las conversaciones" }, 500); }

  const a = analizarSemana(convs.data ?? [], { desde, hasta, leadsCrm: leads.error ? null : (leads.count ?? 0) });
  const conteo = { desde, hasta, conversaciones: a.conversaciones, datos: a.datos, no_autorizo: a.noAutorizo, se_fueron: a.seFueron, leads_crm: a.leadsCrm };
  if (simular) return json({ ok: true, simulado: true, ...conteo, abandono: a.abandono, consejos: a.consejos });
  if (!a.conversaciones) return json({ ok: true, enviado: false, motivo: "sin conversaciones", ...conteo });
  if (!RESEND_API_KEY) return json({ error: "Falta RESEND_API_KEY" }, 500);

  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [CORREO_DESTINO], subject: (prueba ? "[Prueba] " : "") + asunto(a), html: htmlSemana(a) }),
  });
  if (!envio.ok) { console.error("Resend error:", await envio.text()); return json({ error: "No se pudo enviar el correo" }, 502); }
  return json({ ok: true, enviado: true, ...conteo });
});
