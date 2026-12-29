-- ============================================================
-- LoMaz Home — Publicador en redes (publicador.html + api/redes.js)
-- Qué crea:
--   1. conexiones_redes: las cuentas de LoMaz Home conectadas. La credencial va cifrada y
--      NADIE la puede leer desde el navegador (sin permisos ni políticas: solo el servidor).
--   2. publicaciones_redes: una fila por pieza y por red. El equipo la ve; solo el servidor escribe.
--   3. El depósito privado «piezas-redes» para videos y fotos (50 MB por archivo, tope del plan gratis).
--   4. El reloj: cada 5 minutos, y solo si hay algo aprobado para esa hora, llama a api/redes.
-- Se puede ejecutar más de una vez sin dañar nada. Aprobada por Salomón el 29 dic 2026.
--
-- Para deshacer:
--   select cron.unschedule('lomaz-publicador'); select cron.unschedule('lomaz-publicador-diario');
--   drop function public.cron_publicador(text); drop function public.publicador_clic(text);
--   drop table public.publicaciones_redes; drop table public.conexiones_redes;
-- ============================================================

create table if not exists public.conexiones_redes (
  red            text primary key check (red in ('instagram','facebook','threads')),
  cuenta_id      text not null,
  cuenta_nombre  text not null,
  credencial     text not null,              -- cifrada (AES-256-GCM); la clave vive solo en Vercel
  vence_en       timestamptz,                -- null = sin fecha de vencimiento
  estado         text not null default 'activa' check (estado in ('activa','vencida')),
  conectada_en   timestamptz not null default now(),
  conectada_por  uuid,
  actualizada_en timestamptz not null default now()
);
alter table public.conexiones_redes enable row level security;
revoke all on public.conexiones_redes from anon, authenticated;

create table if not exists public.publicaciones_redes (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null unique check (codigo ~ '^[a-z0-9]{6,12}$'),   -- el del enlace corto /r/codigo
  pieza_id         uuid references public.publicaciones_marketing(id) on delete set null,
  propiedad_id     bigint references public.propiedades(id) on delete set null,
  titulo           text not null default '',
  red              text not null check (red in ('instagram','facebook','threads')),
  formato          text not null check (formato in ('reel','carrusel','imagen','texto')),
  texto            text not null default '',
  comentario       text,                     -- primer comentario (Instagram y Facebook)
  archivos         jsonb not null default '[]'::jsonb,  -- [{ruta,tipo,ancho,alto,duracion,peso,alt}]
  portada          text,                     -- ruta de la portada del Reel
  destino_url      text,                     -- a dónde lleva el enlace corto (solo lomazhome.com)
  clics            integer not null default 0,
  programada_para  timestamptz not null,
  estado           text not null default 'por_aprobar'
                   check (estado in ('por_aprobar','aprobada','publicando','publicada','por_revisar','fallida','cancelada')),
  nota             text,                     -- lo que pidió cambiar quien la devolvió
  sello            text,                     -- firma de lo que se aprobó: si algo cambia, ya no coincide y no sale
  aprobada_por     uuid,
  aprobada_en      timestamptz,
  avance           jsonb not null default '{}'::jsonb,
  intentos         integer not null default 0,
  tomada_hasta     timestamptz,
  publicacion_id   text,
  enlace           text,
  error            text,
  publicada_en     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- Una pieza no puede salir dos veces en la misma red.
create unique index if not exists publicaciones_redes_una_por_red
  on public.publicaciones_redes (pieza_id, red) where pieza_id is not null and estado <> 'cancelada';
create index if not exists publicaciones_redes_turno on public.publicaciones_redes (estado, programada_para);

alter table public.publicaciones_redes enable row level security;
revoke all on public.publicaciones_redes from anon, authenticated;
grant select on public.publicaciones_redes to authenticated;
drop policy if exists "publicador_equipo_leer" on public.publicaciones_redes;
create policy "publicador_equipo_leer" on public.publicaciones_redes
  for select to authenticated using (public.es_equipo_marketing(auth.uid()));

-- Suma un clic al enlace corto y dice a dónde lleva. No guarda quién hizo clic.
create or replace function public.publicador_clic(p_codigo text)
returns table (destino_url text, red text, pieza_id uuid, codigo text)
language sql security definer set search_path to '' as $$
  update public.publicaciones_redes p set clics = p.clics + 1
   where p.codigo = p_codigo and p.destino_url is not null
  returning p.destino_url, p.red, p.pieza_id, p.codigo;
$$;
revoke all on function public.publicador_clic(text) from public, anon, authenticated;
grant execute on function public.publicador_clic(text) to service_role;

-- ---------- Depósito privado ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('piezas-redes', 'piezas-redes', false, 52428800, array['video/mp4','video/quicktime','image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 52428800,
  allowed_mime_types = array['video/mp4','video/quicktime','image/jpeg'];

-- El equipo sube y ve. No hay permiso de cambiar ni borrar: así un archivo aprobado no se puede
-- reemplazar por otro. El servidor borra los que ya se publicaron.
drop policy if exists "piezas_redes_leer"  on storage.objects;
drop policy if exists "piezas_redes_subir" on storage.objects;
create policy "piezas_redes_leer" on storage.objects
  for select to authenticated using (bucket_id = 'piezas-redes' and public.es_equipo_marketing(auth.uid()));
create policy "piezas_redes_subir" on storage.objects
  for insert to authenticated with check (bucket_id = 'piezas-redes' and public.es_equipo_marketing(auth.uid()));

-- ---------- El reloj ----------
create or replace function public.cron_publicador(p_accion text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_key text;
begin
  if p_accion = 'avanzar' and not exists (
    select 1 from public.publicaciones_redes
     where estado in ('aprobada','publicando') and programada_para <= now()) then
    return;
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  if v_key is null then raise notice 'Falta el secreto service_role_key'; return; end if;
  perform net.http_post(
    url := 'https://www.lomazhome.com/api/redes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_build_object('accion', p_accion),
    timeout_milliseconds := 60000);
end $$;
revoke all on function public.cron_publicador(text) from public, anon, authenticated;

select cron.schedule('lomaz-publicador', '*/5 * * * *', $$select public.cron_publicador('avanzar')$$);
select cron.schedule('lomaz-publicador-diario', '15 9 * * *', $$select public.cron_publicador('mantenimiento')$$);
