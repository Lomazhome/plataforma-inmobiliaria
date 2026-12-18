-- Pedido de Salomón (18 dic 2026), después del primer día con los leads de portales:
-- 1. Primer mensaje: saludo + video + «¿entre semana o fin de semana?». El video va
--    antes de la última pregunta del mensaje, sea cual sea.
-- 2. Cada inmueble guarda cómo se agendan sus visitas (llaves, propietario, horas
--    autorizadas). Nota solo del equipo: tabla aparte, no se ve en la página pública.
-- 3. «Eliminar lead»: el equipo lo descarta (etapa perdido, motivo «Descartado: …»);
--    si vuelve a escribir por un portal, no regresa a la bandeja.

-- 1. Video antes de la última pregunta
create or replace function public.lh_mensaje_con_video(p_msg text, p_video text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_url text := public.lh_youtube_link(p_video); v_pos int; v_rev text;
begin
  if p_msg is null or v_url is null or position(v_url in p_msg) > 0 then return p_msg; end if;
  -- posición del último «¿» del mensaje
  v_rev := reverse(p_msg);
  v_pos := position('¿' in v_rev);
  if v_pos > 0 then
    v_pos := length(p_msg) - v_pos + 1;
    return rtrim(left(p_msg, v_pos - 1), E' \n\r\t') || E'\n\nAquí puedes ver el video: ' || v_url || E'\n\n' || substr(p_msg, v_pos);
  end if;
  return rtrim(p_msg, E' \n\r\t') || E'\n\nAquí puedes ver el video: ' || v_url;
end $$;
revoke all on function public.lh_mensaje_con_video(text,text) from public, anon;
grant execute on function public.lh_mensaje_con_video(text,text) to service_role;

-- 2. Cómo se agendan las visitas de cada inmueble (solo equipo)
create table if not exists public.propiedad_agenda (
  propiedad_id   bigint primary key references public.propiedades(id) on delete cascade,
  agenda_visitas text,
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);
alter table public.propiedad_agenda enable row level security;
revoke all on table public.propiedad_agenda from anon, authenticated;
grant select on table public.propiedad_agenda to authenticated;
drop policy if exists "agenda_equipo_leer" on public.propiedad_agenda;
create policy "agenda_equipo_leer" on public.propiedad_agenda
  for select to authenticated using (public.es_usuario_activo());

-- Cualquier persona activa del equipo la puede guardar (no solo el asesor del inmueble)
create or replace function public.lh_guardar_agenda_visitas(p_propiedad_id bigint, p_texto text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_usuario_activo() then raise exception 'Solo el equipo de LoMaz'; end if;
  insert into public.propiedad_agenda (propiedad_id, agenda_visitas, updated_at, updated_by)
  values (p_propiedad_id, nullif(btrim(coalesce(p_texto,'')),''), now(), auth.uid())
  on conflict (propiedad_id) do update
    set agenda_visitas = excluded.agenda_visitas, updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function public.lh_guardar_agenda_visitas(bigint,text) from public, anon;
grant execute on function public.lh_guardar_agenda_visitas(bigint,text) to authenticated;

-- Para la rutina de leads (llave de servicio): datos del inmueble del aviso antes de escribir.
create or replace function public.lh_inmueble_para_lead(p_portal text, p_codigo_aviso text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cod text := nullif(btrim(coalesce(p_codigo_aviso,'')),''); v_prop public.propiedades%rowtype; v_hay boolean := false;
begin
  if v_cod is null then return jsonb_build_object('encontrado', false); end if;
  select * into v_prop from public.propiedades p
    where p.metro_realestate_id = v_cod or p.metro_realestate_id like '%-' || v_cod limit 1;
  v_hay := found;
  if not v_hay and v_cod ~ '^\d+$' and lower(coalesce(p_portal,'')) not like 'metro%' then
    select * into v_prop from public.propiedades p where p.id = v_cod::bigint;
    v_hay := found;
  end if;
  if not v_hay then return jsonb_build_object('encontrado', false); end if;
  return jsonb_build_object(
    'encontrado', true, 'propiedad_id', v_prop.id, 'titulo', v_prop.titulo, 'barrio', v_prop.barrio,
    'negocio', v_prop.tipo_negocio, 'video', public.lh_youtube_link(v_prop.video_url),
    'agenda_visitas', (select a.agenda_visitas from public.propiedad_agenda a where a.propiedad_id = v_prop.id),
    'citas_proximas', coalesce((select jsonb_agg(to_char(z.fecha_hora at time zone 'America/Bogota','YYYY-MM-DD HH24:MI') order by z.fecha_hora)
                                from public.citas z where z.propiedad_id::text = v_prop.id::text and z.fecha_hora >= now() and coalesce(z.estado,'') not ilike 'cancel%'), '[]'::jsonb));
end $$;
revoke all on function public.lh_inmueble_para_lead(text,text) from public, anon, authenticated;
grant execute on function public.lh_inmueble_para_lead(text,text) to service_role;

-- 3. registrar_lead_portal: un lead eliminado no vuelve a la bandeja
create or replace function public.registrar_lead_portal(
  p_nombre         text,
  p_telefono       text,
  p_email          text default null,
  p_portal         text default null,   -- 'metrocuadrado' | 'fincaraiz'
  p_codigo_aviso   text default null,   -- '20387-M7287406', 'M7287406' o '36'
  p_aviso          text default null,   -- nombre del aviso como viene en el correo
  p_negocio        text default null,   -- 'arriendo' | 'venta' (si no se encuentra el inmueble)
  p_mensaje        text default null,   -- lo que escribió el interesado
  p_primer_mensaje text default null,   -- WhatsApp listo para enviar
  p_correo_id      text default null    -- id del correo, para no procesarlo dos veces
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_angelica constant uuid := '49002dcd-76db-428e-b379-d510b522b984';
  v_tel    text := public.lh_tel_normalizar(p_telefono);
  v_email  text := nullif(lower(trim(coalesce(p_email,''))), '');
  v_portal text := lower(nullif(trim(coalesce(p_portal,'')), ''));
  v_cod    text := nullif(trim(coalesce(p_codigo_aviso,'')), '');
  v_prop   public.propiedades%rowtype;
  v_hay    boolean := false;
  v_neg    text;
  v_tipo   text;
  v_nombre_portal text;
  v_notas  text;
  v_ex     public.contactos%rowtype;
  v_id     uuid;
  v_msg    text;
begin
  if coalesce(trim(p_nombre),'') = '' and v_tel is null and v_email is null then
    raise exception 'El lead necesita al menos nombre, teléfono o correo';
  end if;

  -- 1. Mismo correo procesado antes: no repetir
  if p_correo_id is not null and (
       exists (select 1 from public.contactos where origen_id = p_correo_id)
    or exists (select 1 from public.contacto_actividades where datos->>'correo_id' = p_correo_id)) then
    return jsonb_build_object('estado','ya_registrado');
  end if;

  v_portal := case when v_portal like 'metro%' then 'metrocuadrado'
                   when v_portal like 'finca%' then 'fincaraiz'
                   else coalesce(v_portal,'portal') end;
  v_nombre_portal := case v_portal when 'metrocuadrado' then 'Metrocuadrado'
                                   when 'fincaraiz' then 'Fincaraíz' else 'un portal' end;

  -- 2. Buscar el inmueble por el código del aviso
  if v_cod is not null then
    select * into v_prop from public.propiedades p
      where p.metro_realestate_id = v_cod
         or p.metro_realestate_id like '%-' || v_cod
      limit 1;
    v_hay := found;
    if not v_hay and v_cod ~ '^\d+$' and v_portal <> 'metrocuadrado' then
      select * into v_prop from public.propiedades p where p.id = v_cod::bigint;
      v_hay := found;
    end if;
  end if;

  v_neg  := case when v_hay then coalesce(v_prop.tipo_negocio, p_negocio) else p_negocio end;
  v_neg  := case when lower(coalesce(v_neg,'')) like 'vent%' then 'venta' else 'arriendo' end;
  v_tipo := case when v_neg = 'venta' then 'comprador' else 'inquilino' end;
  v_msg  := public.lh_mensaje_con_video(p_primer_mensaje, case when v_hay then v_prop.video_url end);
  v_notas := 'Aviso de ' || v_nombre_portal
          || coalesce(': ' || nullif(trim(coalesce(p_aviso,'')),''), '')
          || coalesce(' (código ' || v_cod || ')', '')
          || case when v_cod is not null and not v_hay then ' · no está enlazado a un inmueble de la plataforma' else '' end;

  -- 3. ¿Ya existe? (por teléfono; si no hay teléfono, por correo)
  if v_tel is not null then
    select * into v_ex from public.contactos c where c.telefono = v_tel order by c.created_at desc limit 1;
  elsif v_email is not null then
    select * into v_ex from public.contactos c where c.email = v_email order by c.created_at desc limit 1;
  end if;

  -- 3b. Lead que el equipo eliminó (otra inmobiliaria, no interesa…): no vuelve a la bandeja
  if v_ex.id is not null and v_ex.etapa = 'perdido' and coalesce(v_ex.motivo_perdida,'') like 'Descartado%' then
    insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto, datos)
    values (v_ex.id, null, 'sistema',
      'Volvió a escribir por ' || v_nombre_portal || coalesce(' sobre ' || nullif(trim(coalesce(p_aviso,'')),''), '')
        || ' (sigue eliminado, no vuelve a la bandeja)',
      jsonb_build_object('canal', v_portal, 'fuente', 'portal', 'correo_id', p_correo_id,
                         'codigo_aviso', v_cod, 'propiedad_id', case when v_hay then v_prop.id end));
    return jsonb_build_object('estado','ya_registrado','contacto_id',v_ex.id,'descartado',true);
  end if;

  if v_ex.id is not null then
    insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto, datos)
    values (v_ex.id, null, 'sistema',
      'Volvió a escribir por ' || v_nombre_portal || coalesce(' sobre ' || nullif(trim(coalesce(p_aviso,'')),''), '')
        || coalesce(': ' || nullif(trim(coalesce(p_mensaje,'')),''), ''),
      jsonb_build_object('canal', v_portal, 'fuente', 'portal', 'correo_id', p_correo_id,
                         'codigo_aviso', v_cod, 'propiedad_id', case when v_hay then v_prop.id end));
    update public.contactos set
      etapa = case when etapa in ('cerrado','perdido') then 'nuevo' else etapa end,
      motivo_perdida = case when etapa in ('cerrado','perdido') then null else motivo_perdida end,
      propiedad_id = coalesce(case when v_hay then v_prop.id::text end, propiedad_id),
      email = coalesce(email, v_email),
      mensaje = coalesce(nullif(trim(coalesce(p_mensaje,'')),''), mensaje),
      primer_mensaje = case when etapa in ('nuevo','cerrado','perdido') then coalesce(v_msg, primer_mensaje) else primer_mensaje end,
      asesor_id = coalesce(asesor_id, c_angelica)
    where id = v_ex.id;
    return jsonb_build_object('estado','existente','contacto_id',v_ex.id,
                              'propiedad_id', case when v_hay then v_prop.id end);
  end if;

  -- 4. Nuevo contacto, asignado a Angélica
  insert into public.contactos (nombre, telefono, email, tipo, negocio, propiedad_id, asesor_id,
                                fuente, canal, mensaje, notas, primer_mensaje, origen_id)
  values (coalesce(nullif(trim(p_nombre),''), 'Interesado de ' || v_nombre_portal), v_tel, v_email,
          v_tipo, v_neg, case when v_hay then v_prop.id::text end, c_angelica,
          'portal', v_portal, nullif(trim(coalesce(p_mensaje,'')),''), v_notas, v_msg, p_correo_id)
  returning id into v_id;

  return jsonb_build_object('estado','nuevo','contacto_id',v_id,
                            'propiedad_id', case when v_hay then v_prop.id end);
end;
$$;

revoke all on function public.registrar_lead_portal(text,text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.registrar_lead_portal(text,text,text,text,text,text,text,text,text,text) to service_role;
