-- ============================================================
-- LoMaz Home — Buscador de empresas (empresas.html + api/_lib/empresas)
-- Qué crea:
--   1. empresas_directorio: negocios de Bogotá tomados del mapa abierto Overture Maps. Se renueva cada mes.
--   2. empresas_prospectos: las que se guardan para un inmueble, con su mensaje y en qué va cada una.
--   3. empresas_no_contactar: las que pidieron no recibir mensajes. No vuelven a salir en la búsqueda.
--   4. buscar_empresas(): la búsqueda. prospecto_a_contacto(): pasa UNA empresa escogida a Contactos.
--   5. El reloj: el día 22 de cada mes pide la versión nueva del directorio.
-- Nada de esto envía mensajes. Se puede ejecutar más de una vez sin dañar nada.
--
-- Para deshacer:
--   select cron.unschedule('lomaz-empresas-directorio'); drop function public.cron_empresas();
--   drop function public.buscar_empresas(text[],text,numeric,numeric,numeric,integer);
--   drop function public.prospecto_a_contacto(uuid);
--   drop table public.empresas_prospectos; drop function public.empresas_prospectos_antes();
--   drop table public.empresas_no_contactar; drop table public.empresas_directorio;
-- ============================================================

create table if not exists public.empresas_directorio (
  id          text primary key,             -- el de Overture Maps
  nombre      text not null,
  giro        text not null,
  tipo        text,
  marca       text,
  direccion   text,
  municipio   text,
  telefono    text,
  web         text,
  dominio     text,
  correo      text,
  lat         double precision not null,
  lon         double precision not null,
  confianza   numeric(3,2) not null,
  sedes       integer not null default 1,
  fuentes     text not null,                -- quién aportó el dato
  dato_del    date,                         -- cuándo lo actualizó esa fuente
  version     text not null,
  buscable    text generated always as (translate(lower(nombre), 'áéíóúüñ', 'aeiouun')) stored
);
create index if not exists empresas_directorio_giro on public.empresas_directorio (giro, lat, lon);
alter table public.empresas_directorio enable row level security;
revoke all on public.empresas_directorio from anon, authenticated;
grant select on public.empresas_directorio to authenticated;
drop policy if exists "empresas_directorio_leer" on public.empresas_directorio;
create policy "empresas_directorio_leer" on public.empresas_directorio for select to authenticated using (public.is_admin_user());

create table if not exists public.empresas_no_contactar (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  empresa_id text, telefono text, dominio text, correo text,
  motivo     text,
  creado_por uuid default auth.uid(),
  creado_en  timestamptz not null default now(),
  check (coalesce(empresa_id, telefono, dominio, correo) is not null)
);
alter table public.empresas_no_contactar enable row level security;
revoke all on public.empresas_no_contactar from anon, authenticated;
grant select, insert, delete on public.empresas_no_contactar to authenticated;
drop policy if exists "empresas_no_contactar_equipo" on public.empresas_no_contactar;
create policy "empresas_no_contactar_equipo" on public.empresas_no_contactar for all to authenticated using (public.is_admin_user()) with check (public.is_admin_user());

create table if not exists public.empresas_prospectos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    text not null,              -- sin llave foránea: el directorio se renueva y esto se queda
  propiedad_id  bigint not null references public.propiedades(id) on delete cascade,
  nombre        text not null check (length(trim(nombre)) >= 2),
  giro          text, direccion text, telefono text, web text, dominio text, correo text,
  distancia_km  numeric(5,1),
  puntaje       integer check (puntaje between 0 and 100),
  razones       jsonb not null default '[]'::jsonb,
  fuente        text not null,
  dato_del      date,
  registro      jsonb,                      -- lo que confirmó el registro oficial (razón social, NIT, activa)
  mensaje       text check (length(mensaje) <= 1200),
  estado        text not null default 'por_revisar' check (estado in ('por_revisar','aprobado','escrito','respondio','interesado','reunion','descartado')),
  aprobado_por  uuid, aprobado_en timestamptz, escrito_en timestamptz,
  notas         text,
  contacto_id   uuid references public.contactos(id) on delete set null,
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now(),
  cambiado_en   timestamptz not null default now(),
  unique (empresa_id, propiedad_id)
);
create index if not exists empresas_prospectos_propiedad on public.empresas_prospectos (propiedad_id, estado);
alter table public.empresas_prospectos enable row level security;
revoke all on public.empresas_prospectos from anon, authenticated;
grant select, insert, update, delete on public.empresas_prospectos to authenticated;
drop policy if exists "empresas_prospectos_equipo" on public.empresas_prospectos;
create policy "empresas_prospectos_equipo" on public.empresas_prospectos for all to authenticated using (public.is_admin_user()) with check (public.is_admin_user());

-- Las reglas que no dependen de la pantalla: sin mensaje aprobado no se marca «escrito», cambiar el
-- mensaje borra la aprobación, máximo 10 empresas nuevas al día y ninguna de la lista de no contactar.
create or replace function public.empresas_prospectos_antes()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_hoy integer;
begin
  new.cambiado_en := now();
  if exists (select 1 from public.empresas_no_contactar n where n.empresa_id = new.empresa_id or (new.telefono is not null and n.telefono = new.telefono)
              or (new.dominio is not null and n.dominio = new.dominio) or (new.correo is not null and n.correo = new.correo))
     and new.estado <> 'descartado' then
    raise exception 'Esta empresa pidió no recibir mensajes.';
  end if;
  if tg_op = 'INSERT' then
    new.estado := 'por_revisar'; new.aprobado_por := null; new.aprobado_en := null; new.escrito_en := null; new.contacto_id := null;
    return new;
  end if;
  if new.mensaje is distinct from old.mensaje and old.estado in ('por_revisar','aprobado') then
    new.estado := 'por_revisar'; new.aprobado_por := null; new.aprobado_en := null;
  end if;
  if new.estado is distinct from old.estado then
    if new.estado = 'aprobado' then
      if coalesce(trim(new.mensaje), '') = '' then raise exception 'Falta el mensaje.'; end if;
      new.aprobado_por := auth.uid(); new.aprobado_en := now();
    elsif new.estado = 'escrito' and old.escrito_en is null then
      if old.estado <> 'aprobado' then raise exception 'Primero aprueba el mensaje.'; end if;
      perform pg_advisory_xact_lock(hashtext('empresas_tope_diario'));
      select count(*) into v_hoy from public.empresas_prospectos
        where (escrito_en at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date;
      if v_hoy >= 10 then raise exception 'Ya van 10 empresas hoy. Sigue mañana.'; end if;
      new.escrito_en := now();
    end if;
  end if;
  return new;
end $$;
revoke all on function public.empresas_prospectos_antes() from public, anon, authenticated;
drop trigger if exists empresas_prospectos_antes_tg on public.empresas_prospectos;
create trigger empresas_prospectos_antes_tg before insert or update on public.empresas_prospectos
  for each row execute function public.empresas_prospectos_antes();

-- La búsqueda: por giro o por nombre, alrededor de un punto. Respeta los permisos de quien pregunta.
create or replace function public.buscar_empresas(p_giros text[], p_nombre text, p_lat numeric, p_lon numeric, p_km numeric default 6, p_limite integer default 400)
returns table (id text, nombre text, giro text, tipo text, direccion text, municipio text, telefono text, web text, dominio text, correo text,
               confianza numeric, sedes integer, fuentes text, dato_del date, version text, lat double precision, lon double precision, distancia_km numeric)
language sql stable security invoker set search_path to '' as $$
  with cerca as (
    select d.*, 12742 * asin(sqrt(power(sin(radians(d.lat - p_lat::float8) / 2), 2) + cos(radians(p_lat::float8)) * cos(radians(d.lat)) * power(sin(radians(d.lon - p_lon::float8) / 2), 2))) as km
      from public.empresas_directorio d
     where (coalesce(cardinality(p_giros), 0) = 0 or d.giro = any(p_giros))
       and (coalesce(trim(p_nombre), '') = '' or not exists (
             select 1 from regexp_split_to_table(translate(lower(trim(p_nombre)), 'áéíóúüñ', 'aeiouun'), '\s+') w
              where position(w in d.buscable) = 0))
       and d.lat between p_lat::float8 - p_km::float8 / 110 and p_lat::float8 + p_km::float8 / 110
       and d.lon between p_lon::float8 - p_km::float8 / 110 and p_lon::float8 + p_km::float8 / 110)
  select c.id, c.nombre, c.giro, c.tipo, c.direccion, c.municipio, c.telefono, c.web, c.dominio, c.correo, c.confianza, c.sedes, c.fuentes, c.dato_del, c.version, c.lat, c.lon,
         round(c.km::numeric, 1)
    from cerca c
   where c.km <= p_km
     and not exists (select 1 from public.empresas_no_contactar n where n.empresa_id = c.id or n.telefono = c.telefono or n.dominio = c.dominio or n.correo = c.correo)
   order by c.km limit least(greatest(p_limite, 1), 1000)
$$;
revoke all on function public.buscar_empresas(text[],text,numeric,numeric,numeric,integer) from public, anon;
grant execute on function public.buscar_empresas(text[],text,numeric,numeric,numeric,integer) to authenticated;

-- Pasar a Contactos SOLO la que se escogió. Entra con tipo «otro» y con origen marcado a propósito:
-- los interesados «nuevos» de tipo comprador o inquilino reciben un WhatsApp automático de Lomi a los
-- cinco minutos, y una empresa que no nos ha escrito no debe recibirlo ni entrar a la secuencia de seguimiento.
create or replace function public.prospecto_a_contacto(p_id uuid)
returns jsonb language plpgsql security invoker set search_path to '' as $$
declare p public.empresas_prospectos%rowtype; v_contacto uuid; v_tel text; v_op text; v_nuevo boolean := false;
begin
  if not public.is_admin_user() then raise exception 'Tu usuario no puede pasar empresas a Contactos.'; end if;
  select * into p from public.empresas_prospectos where id = p_id for update;
  if not found then raise exception 'Esa empresa ya no está guardada.'; end if;
  if p.contacto_id is not null then return jsonb_build_object('contacto_id', p.contacto_id, 'nuevo', false); end if;
  v_tel := public.lh_tel_normalizar(p.telefono);
  select c.id into v_contacto from public.contactos c
    where (v_tel is not null and c.telefono = v_tel) or (p.correo is not null and c.email = lower(p.correo)) order by c.created_at desc limit 1;
  if v_contacto is null then
    select case when lower(tipo_operacion) like 'arr%' then 'arriendo' else 'venta' end into v_op from public.propiedades where id = p.propiedad_id;
    insert into public.contactos (nombre, telefono, email, tipo, negocio, etapa, propiedad_id, asesor_id, fuente, canal, notas, origen_tabla, origen_id)
    values (p.nombre, p.telefono, p.correo, 'otro', v_op, case when p.escrito_en is null then 'nuevo' else 'contactado' end, p.propiedad_id::text, auth.uid(), 'otro', 'buscador_empresas',
            'Empresa del buscador. Dato de ' || p.fuente || coalesce(' del ' || to_char(p.dato_del, 'DD/MM/YYYY'), '') || coalesce(E'\nPágina: ' || p.web, '') || coalesce(E'\nNIT: ' || (p.registro->>'nit'), ''),
            'empresas_prospectos', p.id::text)
    returning id into v_contacto;
    v_nuevo := true;
  end if;
  insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto)
  values (v_contacto, auth.uid(), 'nota', 'Escogida en el buscador de empresas para el inmueble ' || p.propiedad_id);
  update public.empresas_prospectos set contacto_id = v_contacto where id = p.id;
  return jsonb_build_object('contacto_id', v_contacto, 'nuevo', v_nuevo);
end $$;
revoke all on function public.prospecto_a_contacto(uuid) from public, anon;
grant execute on function public.prospecto_a_contacto(uuid) to authenticated;

-- ---------- El reloj ----------
create or replace function public.cron_empresas()
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  if v_key is null then raise notice 'Falta el secreto service_role_key'; return; end if;
  perform net.http_post(url := 'https://www.lomazhome.com/api/empresas',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{"accion":"actualizar"}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function public.cron_empresas() from public, anon, authenticated;
select cron.schedule('lomaz-empresas-directorio', '30 8 22 * *', $$select public.cron_empresas()$$);
