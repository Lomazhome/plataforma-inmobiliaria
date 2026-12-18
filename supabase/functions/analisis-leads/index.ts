// Edge Function: analisis-leads
// Cada lunes manda por correo el análisis de la semana de los leads en Contactos: cuántos llegaron
// y de dónde, cuánto tardó cada asesor en escribirles, qué leads quedaron sin seguimiento, qué
// fuente llega a cita y qué mejorar (los consejos los escribe Claude en /api/consejos-leads, con
// solo números; si no responde, van los consejos por reglas de analizar.js).
// Guarda los números de cada semana en `analisis_leads_semanal` para compararlos con la siguiente.
//
// Seguridad: igual que analisis-aria. Lee `contactos` con la llave de QUIEN LLAMA y solo la
// llave de servicio puede; con la llave pública no devuelve nada y aquí no se envía nada.
// Cuerpo opcional: { "simular": true } devuelve el análisis sin enviar ni guardar nada.
//                  { "prueba": true } mira los últimos `dias` hasta ahora, marca el asunto como
//                  [Prueba] y no guarda la semana.
//                  { "dias": 7 } cambia cuántos días mira (máximo 31).
// Secretos: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM (ya existen).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { analizarSemana, htmlSemana, asunto, fechaEn, paraIA, resumenCorto, INICIO_CRM } from "./analizar.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("RESEND_FROM") ?? Deno.env.get("FROM_EMAIL") ?? "LoMaz Home <noreply@lomazhome.com>";
const CORREO_DESTINO = "lomazhome@gmail.com";
const URL_CONSEJOS = "https://www.lomazhome.com/api/consejos-leads";
const DIA = 86400000;
const NOMBRE_DE_TRATO: Record<string, string> = {
  "49002dcd-76db-428e-b379-d510b522b984": "Angélica",
  "25860b08-7c70-4db2-b67e-e380c6bf4a18": "Marleny",
};

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

async function consejosIA(numeros: unknown, clave: string): Promise<{ consejos: string[]; lo_bueno: string } | null> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 40000);
  try {
    const r = await fetch(URL_CONSEJOS, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
      body: JSON.stringify({ numeros }),
      signal: corte.signal,
    });
    const x = await r.json().catch(() => null);
    if (!r.ok || !x?.ok || !Array.isArray(x.consejos) || !x.consejos.length) { console.error("consejos-leads:", r.status, JSON.stringify(x).slice(0, 200)); return null; }
    return { consejos: x.consejos.map(String).slice(0, 4), lo_bueno: String(x.lo_bueno || "") };
  } catch (e) {
    console.error("consejos-leads:", String(e));
    return null;
  } finally {
    clearTimeout(reloj);
  }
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

  // Semana normal: de la medianoche de Bogotá de hace `dias` días a la medianoche de hoy.
  // Prueba o simulación: los últimos `dias` días hasta ahora.
  const ahora = Date.now();
  const hoy = fechaEn(new Date(ahora));
  const enVivo = prueba || simular;
  const finMs = enVivo ? ahora : Date.parse(hoy + "T05:00:00Z");
  const inicioMs = enVivo ? Date.parse(fechaEn(new Date(ahora - (dias - 1) * DIA)) + "T05:00:00Z") : finMs - dias * DIA;
  const desde = fechaEn(new Date(inicioMs + 3600000));
  const hasta = fechaEn(new Date(finMs - 1000));

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
  const [contactos, actividades, seguimientos, citas, perfiles, anterior] = await Promise.all([
    sb.from("contactos").select("id,nombre,tipo,etapa,asesor_id,fuente,canal,motivo_perdida,proxima_fecha,created_at,updated_at,cerrado_at").gte("created_at", INICIO_CRM).limit(5000),
    sb.from("contacto_actividades").select("contacto_id,usuario_id,tipo,created_at").gte("created_at", INICIO_CRM).not("usuario_id", "is", null).limit(20000),
    sb.from("contacto_seguimientos").select("contacto_id,fecha,hecho,omitido").eq("hecho", false).eq("omitido", false),
    sb.from("citas").select("asesor_id,estado,fecha_hora").gte("fecha_hora", new Date(inicioMs).toISOString()).lt("fecha_hora", new Date(finMs).toISOString()),
    sb.from("perfiles_usuarios").select("id,nombre_completo"),
    sb.from("analisis_leads_semanal").select("datos").lt("semana_desde", desde).order("semana_desde", { ascending: false }).limit(1),
  ]);
  const error = contactos.error || actividades.error || seguimientos.error || citas.error || perfiles.error;
  if (error) { console.error("analisis-leads:", error.message); return json({ error: "No se pudieron leer los datos" }, 500); }

  const nombres: Record<string, string> = {};
  (perfiles.data ?? []).forEach((p: { id: string; nombre_completo: string | null }) => {
    nombres[p.id] = NOMBRE_DE_TRATO[p.id] ?? (p.nombre_completo ? String(p.nombre_completo).split(/\s+/)[0] : "Usuario");
  });

  const a = analizarSemana({
    desde, hasta, inicioMs, finMs, ahoraMs: ahora,
    contactos: contactos.data ?? [], actividades: actividades.data ?? [], seguimientos: seguimientos.data ?? [], citas: citas.data ?? [],
    nombres, anterior: anterior.error ? null : (anterior.data?.[0]?.datos ?? null),
  });

  const ia = await consejosIA(paraIA(a), SERVICE_ROLE);
  const consejos = ia?.consejos?.length ? ia.consejos : a.consejos;
  const conteo = { desde, hasta, leads: a.leads, respondidos: a.respondidos, sin_respuesta: a.sin_respuesta, mediana_min: a.mediana_min, citas: a.citas, activos: a.activos, sin_seguimiento: a.sin_seguimiento, consejos_ia: !!ia };
  if (simular) return json({ ok: true, simulado: true, ...conteo, por_asesor: a.por_asesor, por_fuente: a.por_fuente, consejos, lo_bueno: ia?.lo_bueno ?? "" });

  if (!prueba) {
    const g = await sb.from("analisis_leads_semanal").upsert({ semana_desde: desde, semana_hasta: hasta, datos: resumenCorto(a), consejos }, { onConflict: "semana_desde" });
    if (g.error) console.error("analisis-leads guardar:", g.error.message);
  }
  if (!a.leads && !a.activos) return json({ ok: true, enviado: false, motivo: "sin leads", ...conteo });
  if (!RESEND_API_KEY) return json({ error: "Falta RESEND_API_KEY" }, 500);

  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [CORREO_DESTINO], subject: (prueba ? "[Prueba] " : "") + asunto(a), html: htmlSemana(a, { consejos, loBueno: ia?.lo_bueno ?? "", conIA: !!ia }) }),
  });
  if (!envio.ok) { console.error("Resend error:", await envio.text()); return json({ error: "No se pudo enviar el correo" }, 502); }
  return json({ ok: true, enviado: true, ...conteo });
});
