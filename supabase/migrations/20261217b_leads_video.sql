-- Leads de portales: el primer mensaje lleva el video de YouTube del inmueble
-- (pedido de Salomón, 17 dic 2026). La función lo agrega sola cuando el
-- inmueble tiene video_url; la rutina de cada 2 horas no tiene que ponerlo.

-- Deja un enlace de YouTube limpio y corto (sin ?si=, sin /embed/).
create or replace function public.lh_youtube_link(p_url text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_url is null or btrim(p_url) = '' then null
    when p_url ~* '(youtu\.be/|youtube\.com/(watch\?v=|embed/|shorts/))([A-Za-z0-9_-]{6,})' then
      case when p_url ~* 'youtube\.com/shorts/'
           then 'https://youtube.com/shorts/' || (regexp_match(p_url, '(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/))([A-Za-z0-9_-]{6,})', 'i'))[1]
           else 'https://youtu.be/' || (regexp_match(p_url, '(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/))([A-Za-z0-9_-]{6,})', 'i'))[1]
      end
    else null end
$$;

-- Mete «Aquí puedes ver el video: …» antes de la pregunta de las horas
-- (o al final si no hay pregunta). Si el mensaje ya trae el enlace, no lo repite.
create or replace function public.lh_mensaje_con_video(p_msg text, p_video text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_url text := public.lh_youtube_link(p_video); v_pos int;
begin
  if p_msg is null or v_url is null or position(v_url in p_msg) > 0 then return p_msg; end if;
  v_pos := position('¿Te queda bien' in p_msg);
  if v_pos > 0 then
    return rtrim(left(p_msg, v_pos - 1)) || ' Aquí puedes ver el video: ' || v_url || E'\n\n' || substr(p_msg, v_pos);
  end if;
  return rtrim(p_msg) || E'\n\nAquí puedes ver el video: ' || v_url;
end $$;

revoke all on function public.lh_mensaje_con_video(text,text) from public, anon;
revoke all on function public.lh_youtube_link(text) from public, anon;
grant execute on function public.lh_youtube_link(text) to authenticated, service_role;
grant execute on function public.lh_mensaje_con_video(text,text) to service_role;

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
