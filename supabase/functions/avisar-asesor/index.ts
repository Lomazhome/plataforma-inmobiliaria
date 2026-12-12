// Edge Function: avisar-asesor
// Le avisa por correo al asesor responsable que alguien dejó sus datos en la ficha de su inmueble.
// La llama api/interes-inmueble.js (Vercel) con { contacto_id, propiedad_id }.
// Secretos: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM (ya existen)
//
// Seguridad:
// - Se despliega con verify_jwt = false porque la función revisa el permiso ella misma: lee el
//   contacto con la llave de QUIEN LLAMA. Solo la llave de servicio puede leer `contactos`;
//   con la llave pública (anon) la base de datos responde que no y aquí no se envía nada.
// - El destinatario siempre es el asesor del inmueble: no se puede pedir otro correo.
// - El correo lleva solo el primer nombre y el enlace a Contactos (que pide iniciar sesión).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("RESEND_FROM") ?? Deno.env.get("FROM_EMAIL") ?? "LoMaz Home <noreply@lomazhome.com>";
const CORREO_RESPALDO = "lomazhome@gmail.com"; // si el inmueble no tiene asesor activo

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

function esc(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function plantilla(asesor: string, nombre: string, inmueble: string, enlace: string) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4F6FA;font-family:Arial,Helvetica,sans-serif;color:#12233F;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;padding:28px 14px;"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:14px;overflow:hidden;">
      <tr><td style="background:#0D1B2E;padding:20px 28px;font-family:Georgia,serif;font-size:22px;color:#FFFFFF;">Lo<i style="color:#C9A96E;">Maz</i> Home</td></tr>
      <tr><td style="padding:28px 28px 8px;font-size:16px;line-height:1.6;">
        <p style="margin:0 0 14px;">Hola, ${esc(asesor)}.</p>
        <p style="margin:0 0 14px;"><b>${esc(nombre)}</b> dejó sus datos en la ficha de <b>${esc(inmueble)}</b>.</p>
        <p style="margin:0 0 22px;">Escríbele o llama tan pronto como sea posible.</p>
        <a href="${enlace}" style="display:inline-block;background:#C9A96E;color:#0D1B2E;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px;">Abrir el contacto</a>
      </td></tr>
      <tr><td style="padding:22px 28px 28px;font-size:13px;line-height:1.6;color:#5A6A86;">Su teléfono y su correo están en Contactos, con la autorización de datos ya registrada.</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const clave = req.headers.get("apikey") ?? "";
  let contactoId = "", propiedadId = 0;
  try {
    const c = await req.json();
    contactoId = String(c?.contacto_id ?? "");
    propiedadId = Number(c?.propiedad_id ?? 0);
  } catch (_e) { return json({ error: "JSON inválido" }, 400); }
  if (!clave || !/^[0-9a-f-]{36}$/i.test(contactoId) || !Number.isInteger(propiedadId) || propiedadId <= 0) return json({ error: "Datos incompletos" }, 400);

  const r = await fetch(`${SUPABASE_URL}/rest/v1/contactos?id=eq.${contactoId}&select=nombre`, { headers: { apikey: clave, Authorization: `Bearer ${clave}` } });
  const filas = r.ok ? await r.json() : [];
  if (!filas.length) return json({ error: "Sin permiso" }, 403);
  if (!RESEND_API_KEY) return json({ error: "Falta RESEND_API_KEY" }, 500);

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
  const { data: prop } = await sb.from("propiedades").select("titulo, asesor_id").eq("id", propiedadId).maybeSingle();
  if (!prop) return json({ error: "Inmueble no encontrado" }, 404);

  let correo = CORREO_RESPALDO, asesor = "equipo";
  if (prop.asesor_id) {
    const { data: perfil } = await sb.from("perfiles_usuarios").select("nombre_completo, activo").eq("id", prop.asesor_id).maybeSingle();
    if (perfil && perfil.activo !== false) {
      const { data: u } = await sb.auth.admin.getUserById(prop.asesor_id);
      if (u?.user?.email) { correo = u.user.email; asesor = perfil.nombre_completo || asesor; }
    }
  }

  const nombre = String(filas[0].nombre || "Alguien").trim().split(/\s+/)[0];
  const inmueble = String(prop.titulo || `inmueble ${propiedadId}`).replace(/\s+/g, " ").trim();
  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM_EMAIL, to: [correo],
      subject: `Nuevo contacto: ${nombre} · ${inmueble}`.slice(0, 180),
      html: plantilla(asesor, nombre, inmueble, `https://www.lomazhome.com/contactos.html?id=${contactoId}`),
    }),
  });
  if (!envio.ok) { console.error("Resend error:", await envio.text()); return json({ error: "No se pudo enviar el correo" }, 502); }
  return json({ ok: true });
});
