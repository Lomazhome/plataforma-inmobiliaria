// Edge Function: resumen-seguimientos
// Cada mañana manda por correo a quién hay que escribirle hoy en Contactos (seguimientos,
// acciones programadas, contactos nuevos sin escribir y citas de hoy y mañana).
// Por ahora todo va a un solo correo (CORREO_DESTINO); mandarlo a cada asesora es un paso aparte.
//
// Seguridad: verify_jwt = false porque la función revisa el permiso ella misma, igual que
// avisar-asesor: lee `contactos` con la llave de QUIEN LLAMA y solo la llave de servicio puede.
// Con la llave pública la base de datos no devuelve nada y aquí no se envía nada.
// Cuerpo opcional: { "simular": true } devuelve los conteos sin enviar el correo.
// Secretos: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM (ya existen).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { armarResumen, htmlResumen, asunto, fechaEn } from "./armar.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("RESEND_FROM") ?? Deno.env.get("FROM_EMAIL") ?? "LoMaz Home <noreply@lomazhome.com>";
const CORREO_DESTINO = "lomazhome@gmail.com";

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const clave = req.headers.get("apikey") ?? auth.replace(/^Bearer\s+/i, "");
  if (!clave) return json({ error: "Sin permiso" }, 403);
  let simular = false;
  try { const c = await req.json(); simular = c?.simular === true; } catch (_e) { /* cuerpo vacío */ }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/contactos?select=id&limit=1`, { headers: { apikey: clave, Authorization: `Bearer ${clave}` } });
  const filas = r.ok ? await r.json() : [];
  if (!Array.isArray(filas) || !filas.length) return json({ error: "Sin permiso" }, 403);

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
  const hoy = fechaEn(new Date());
  const [contactos, seguimientos, citas, perfiles] = await Promise.all([
    sb.from("contactos").select("id,nombre,tipo,etapa,asesor_id,proxima_fecha,proxima_accion,created_at").not("etapa", "in", "(cerrado,perdido)"),
    sb.from("contacto_seguimientos").select("contacto_id,dia,fecha,hecho,omitido").eq("hecho", false).eq("omitido", false).lte("fecha", hoy),
    sb.from("citas").select("titulo,estado,fecha_hora,asesor_id,contacto_id").gte("fecha_hora", new Date(Date.now() - 86400000).toISOString()).lte("fecha_hora", new Date(Date.now() + 3 * 86400000).toISOString()),
    sb.from("perfiles_usuarios").select("id,nombre_completo"),
  ]);
  const error = contactos.error || seguimientos.error || citas.error;
  if (error) { console.error("resumen-seguimientos:", error.message); return json({ error: "No se pudieron leer los datos" }, 500); }

  const resumen = armarResumen({ hoy, contactos: contactos.data ?? [], seguimientos: seguimientos.data ?? [], citas: citas.data ?? [] });
  const conteo = { hoy, pendientes: resumen.pendientes.length, atrasados: resumen.atrasados, citas_hoy: resumen.citasHoy.length, citas_manana: resumen.citasManana.length, quietos: resumen.quietos.length };
  if (simular) return json({ ok: true, simulado: true, ...conteo });
  if (!resumen.total) return json({ ok: true, enviado: false, motivo: "nada pendiente", ...conteo });
  if (!RESEND_API_KEY) return json({ error: "Falta RESEND_API_KEY" }, 500);

  const nombres: Record<string, string> = {};
  (perfiles.data ?? []).forEach((p: { id: string; nombre_completo: string | null }) => { if (p.nombre_completo) nombres[p.id] = String(p.nombre_completo).split(/\s+/)[0]; });

  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [CORREO_DESTINO], subject: asunto(resumen), html: htmlResumen(resumen, { nombres }) }),
  });
  if (!envio.ok) { console.error("Resend error:", await envio.text()); return json({ error: "No se pudo enviar el correo" }, 502); }
  return json({ ok: true, enviado: true, ...conteo });
});
