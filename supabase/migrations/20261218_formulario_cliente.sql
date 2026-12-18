-- Formulario del cliente (mis-datos.html?c=<consent_token>): el cliente llena sus propios
-- datos y autoriza su tratamiento en una sola página. No entra a la app; el enlace lleva el
-- consent_token de su contacto. Solo se devuelve su primer nombre y tipo, nada más.

create or replace function public.lh_cliente_datos_inicio(p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  if p_token is null or length(p_token) < 12 then return jsonb_build_object('valido',false); end if;
  select split_part(coalesce(c.nombre,''),' ',1) as nombre, c.tipo, c.negocio, (c.consent_at is not null) as autorizo
    into r from public.contactos c where c.consent_token = p_token and c.anonimizado_at is null;
  if not found then return jsonb_build_object('valido',false); end if;
  return jsonb_build_object('valido',true,'nombre',r.nombre,'tipo',r.tipo,'negocio',r.negocio,'autorizo',r.autorizo);
end $$;

create or replace function public.lh_cliente_guardar_datos(p_token text, p_datos jsonb, p_version text, p_pagina text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  c public.contactos%rowtype;
  d jsonb := coalesce(p_datos,'{}'::jsonb);
  t text; n numeric; h int; cuando text; com text; nota text := '';
begin
  if p_token is null or length(p_token) < 12 then return jsonb_build_object('ok',false); end if;
  if coalesce((d->>'autoriza')::boolean,false) is not true then return jsonb_build_object('ok',false,'motivo','sin_autorizacion'); end if;
  select * into c from public.contactos x where x.consent_token = p_token and x.anonimizado_at is null;
  if not found then return jsonb_build_object('ok',false); end if;

  -- textos cortos y limpios
  t := nullif(left(btrim(d->>'nombre'),120),''); if t is not null then c.nombre := t; end if;
  t := nullif(left(regexp_replace(coalesce(d->>'telefono',''),'[^0-9+]','','g'),20),''); if t is not null and length(t)>=7 then c.telefono := t; end if;
  t := nullif(lower(left(btrim(d->>'email'),160)),''); if t is not null and t ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then c.email := t; end if;
  t := d->>'tipo'; if t in ('propietario','comprador','inquilino') then c.tipo := t; end if;
  t := d->>'negocio'; if t in ('venta','arriendo','ambos') then c.negocio := t; end if;
  t := nullif(left(btrim(d->>'tipo_inmueble'),40),'');
  if t is not null then if c.tipo='propietario' then c.tipo_inmueble := t; else c.tipo_inmueble_interes := t; end if; end if;
  t := nullif(left(btrim(d->>'zona'),160),'');
  if t is not null then if c.tipo='propietario' then c.zona := t; else c.zonas_interes := t; end if; end if;
  n := nullif(regexp_replace(coalesce(d->>'valor',''),'[^0-9]','','g'),'')::numeric;
  if n is not null and n between 100000 and 1000000000000 then
    if c.tipo='propietario' then c.precio_esperado := n; else c.presupuesto_max := n; end if;
  end if;
  h := nullif(regexp_replace(coalesce(d->>'habitaciones',''),'[^0-9]','','g'),'')::int;
  if h is not null and h between 0 and 20 then if c.tipo='propietario' then c.habitaciones := h; else c.habitaciones_min := h; end if; end if;
  n := nullif(regexp_replace(coalesce(d->>'m2',''),'[^0-9.]','','g'),'')::numeric;
  if n is not null and n between 5 and 100000 and c.tipo='propietario' then c.m2 := n; end if;
  cuando := nullif(left(btrim(d->>'cuando'),80),'');
  if cuando is not null and c.tipo='propietario' then c.fecha_venta := cuando; end if;
  com := nullif(left(btrim(d->>'comentario'),600),'');
  if cuando is not null and c.tipo<>'propietario' then nota := 'Para cuándo: '||cuando; end if;
  if com is not null then nota := nota||case when nota<>'' then E'\n' else '' end||'Comentario del cliente: '||com; end if;
  if nota<>'' then c.notas := coalesce(nullif(c.notas,'')||E'\n','')||nota; end if;

  update public.contactos x set
    nombre=c.nombre, telefono=c.telefono, email=c.email, tipo=c.tipo, negocio=c.negocio,
    tipo_inmueble=c.tipo_inmueble, tipo_inmueble_interes=c.tipo_inmueble_interes, zona=c.zona, zonas_interes=c.zonas_interes,
    precio_esperado=c.precio_esperado, presupuesto_max=c.presupuesto_max, habitaciones=c.habitaciones, habitaciones_min=c.habitaciones_min,
    m2=c.m2, fecha_venta=c.fecha_venta, notas=c.notas,
    consent_at=coalesce(x.consent_at, now()), consent_version=coalesce(x.consent_version, left(p_version,40)),
    consent_canal=coalesce(x.consent_canal,'formulario_cliente'), consent_pagina=coalesce(x.consent_pagina, left(p_pagina,120)),
    updated_at=now()
  where x.id=c.id;

  insert into public.contacto_actividades(contacto_id, usuario_id, tipo, texto, datos)
  values (c.id, null, 'sistema', 'El cliente llenó sus datos en el formulario y autorizó su tratamiento', d - 'autoriza');
  return jsonb_build_object('ok',true,'nombre',split_part(c.nombre,' ',1));
end $$;

revoke all on function public.lh_cliente_datos_inicio(text) from public;
revoke all on function public.lh_cliente_guardar_datos(text,jsonb,text,text) from public;
grant execute on function public.lh_cliente_datos_inicio(text) to anon, authenticated;
grant execute on function public.lh_cliente_guardar_datos(text,jsonb,text,text) to anon, authenticated;
