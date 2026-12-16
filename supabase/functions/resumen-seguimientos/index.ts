// Edge Function: resumen-seguimientos
// Cada mañana manda por correo a quién hay que escribirle hoy en Contactos (seguimientos,
// acciones programadas, contactos nuevos sin escribir y citas de hoy y mañana).
// El correo completo va a CORREO_DESTINO. Además, cada asesora que esté en ASESORAS_CON_CORREO
// recibe en el correo de su cuenta solo sus propios contactos y citas (solo si tiene algo pendiente).
//
// Seguridad: verify_jwt = false porque la función revisa el permiso ella misma, igual que
// avisar-asesor: lee `contactos` con la llave de QUIEN LLAMA y solo la llave de servicio puede.
// Con la llave pública la base de datos no devuelve nada y aquí no se envía nada.
// Cuerpo opcional: { "simular": true } devuelve los conteos (también por asesora) sin enviar nada.
//                  { "vista_previa_asesora": "<id>" } manda la versión de esa asesora a CORREO_DESTINO.
// Secretos: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM (ya existen).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { armarResumen, htmlResumen, asunto, fechaEn, datosDeAsesora } from "./armar.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("RESEND_FROM") ?? Deno.env.get("FROM_EMAIL") ?? "LoMaz Home <noreply@lomazhome.com>";
const CORREO_DESTINO = "lomazhome@gmail.com";
// Ids de perfiles_usuarios de las asesoras que reciben su propio correo. Vacío = apagado.
// Solo se agrega una asesora con el sí de Salomón.
const ASESORAS_CON_CORREO: string[] = [
  "49002dcd-76db-428e-b379-d510b522b984", // Angélica (activado por Salomón el 16 dic 2026)
  "63207bcd-3386-485c-b86d-00c6ccd77152", // Francy
  "25860b08-7c70-4db2-b67e-e380c6bf4a18", // Marleny
];
// Nombre con que se les dice en LoMaz cuando no es el primero de su nombre completo.
const NOMBRE_DE_TRATO: Record<string, string> = {
  "49002dcd-76db-428e-b379-d510b522b984": "Angélica",
  "25860b08-7c70-4db2-b67e-e380c6bf4a18": "Marleny",
};

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const clave = req.headers.get("apikey") ?? auth.replace(/^Bearer\s+/i, "");
  if (!clave) return json({ error: "Sin permiso" }, 403);
  let simular = false, vistaPrevia = "";
  try {
    const c = await req.json();
    simular = c?.simular === true;
    if (typeof c?.vista_previa_asesora === "string") vistaPrevia = c.vista_previa_asesora;
  } catch (_e) { /* cuerpo vacío */ }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/contactos?select=id&limit=1`, { headers: { apikey: clave, Authorization: `Bearer ${clave}` } });
  const filas = r.ok ? await r.json() : [];
  if (!Array.isArray(filas) || !filas.length) return json({ error: "Sin permiso" }, 403);

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
  const hoy = fechaEn(new Date());
  const [contactos, seguimientos, citas, perfiles] = await Promise.all([
    sb.from("contactos").select("id,nombre,tipo,etapa,asesor_id,proxima_fecha,proxima_accion,created_at").not("etapa", "in", "(cerrado,perdido)"),
    sb.from("contacto_seguimientos").select("contacto_id,dia,fecha,hecho,omitido").eq("hecho", false).eq("omitido", false).lte("fecha", hoy),
    sb.from("citas").select("titulo,estado,fecha_hora,asesor_id,contacto_id").gte("fecha_hora", new Date(Date.now() - 86400000).toISOString()).lte("fecha_hora", new Date(Date.now() + 3 * 86400000).toISOString()),
    sb.from("perfiles_usuarios").select("id,nombre_completo,activo"),
  ]);
  const error = contactos.error || seguimientos.error || citas.error;
  if (error) { console.error("resumen-seguimientos:", error.message); return json({ error: "No se pudieron leer los datos" }, 500); }

  const datos = { hoy, contactos: contactos.data ?? [], seguimientos: seguimientos.data ?? [], citas: citas.data ?? [] };
  const resumen = armarResumen(datos);
  const conteo = { hoy, pendientes: resumen.pendientes.length, atrasados: resumen.atrasados, citas_hoy: resumen.citasHoy.length, citas_manana: resumen.citasManana.length, quietos: resumen.quietos.length };

  const nombres: Record<string, string> = {};
  const activas = new Set<string>();
  (perfiles.data ?? []).forEach((p: { id: string; nombre_completo: string | null; activo: boolean | null }) => {
    if (NOMBRE_DE_TRATO[p.id]) nombres[p.id] = NOMBRE_DE_TRATO[p.id];
    else if (p.nombre_completo) nombres[p.id] = String(p.nombre_completo).split(/\s+/)[0];
    if (p.activo !== false) activas.add(p.id);
  });
  const deAsesora = (id: string) => armarResumen(datosDeAsesora(datos, id));
  const tieneAlgo = (r: ReturnType<typeof armarResumen>) => r.pendientes.length + r.citasHoy.length + r.citasManana.length > 0;

  if (simular) {
    const ids = Array.from(new Set((datos.contactos as { asesor_id: string | null }[]).map((c) => c.asesor_id).filter(Boolean))) as string[];
    const asesoras = ids.map((id) => { const r = deAsesora(id); return { nombre: nombres[id] ?? "?", pendientes: r.pendientes.length, citas: r.citasHoy.length + r.citasManana.length, recibe_correo: ASESORAS_CON_CORREO.includes(id) }; });
    return json({ ok: true, simulado: true, ...conteo, asesoras });
  }
  if (!RESEND_API_KEY) return json({ error: "Falta RESEND_API_KEY" }, 500);

  const enviar = async (para: string, asuntoCorreo: string, html: string) => {
    const envio = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_EMAIL, to: [para], subject: asuntoCorreo, html }),
    });
    if (!envio.ok) console.error("Resend error:", await envio.text());
    return envio.ok;
  };

  if (vistaPrevia) {
    if (!nombres[vistaPrevia]) return json({ error: "Asesora no encontrada" }, 404);
    const r = deAsesora(vistaPrevia);
    const ok = await enviar(CORREO_DESTINO, `[Vista previa para ${nombres[vistaPrevia]}] ${asunto(r)}`, htmlResumen(r, { saludo: nombres[vistaPrevia] }));
    return ok ? json({ ok: true, vista_previa: true, pendientes: r.pendientes.length }) : json({ error: "No se pudo enviar el correo" }, 502);
  }

  let enviado = false;
  if (resumen.total) {
    enviado = await enviar(CORREO_DESTINO, asunto(resumen), htmlResumen(resumen, { nombres }));
    if (!enviado) return json({ error: "No se pudo enviar el correo" }, 502);
  }

  // Correo de cada asesora, a la dirección de su cuenta en la página.
  const aAsesoras: string[] = [];
  for (const id of ASESORAS_CON_CORREO) {
    if (!activas.has(id)) continue;
    const r = deAsesora(id);
    if (!tieneAlgo(r)) continue;
    const { data: u } = await sb.auth.admin.getUserById(id);
    const correo = u?.user?.email;
    if (!correo) continue;
    if (await enviar(correo, asunto(r), htmlResumen(r, { saludo: nombres[id] ?? "" }))) aAsesoras.push(nombres[id] ?? id);
  }
  return json({ ok: true, enviado, asesoras: aAsesoras, ...conteo });
});
