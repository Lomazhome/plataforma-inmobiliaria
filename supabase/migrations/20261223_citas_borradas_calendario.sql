-- Citas que se borran del Google Calendar (propuesta del 23 dic 2026, sin aplicar hasta el sí de Salomón).
-- Nueva forma de llamar: registrar_citas_calendario(eventos, desde, hasta). Hace lo mismo que la de un solo
-- argumento y, además, marca «Cancelada» la cita que vino del calendario, con fecha futura dentro del rango,
-- que ya no está en la lectura. No envía mensajes. La llamada vieja (solo eventos) sigue igual.
-- Protecciones: si la lectura no trae ningún evento CITA no se cancela nada; solo citas con calendario_evento_id
-- (las creadas en Contactos no se tocan); si el evento vuelve a aparecer, la llamada normal la deja «Programada».
create or replace function public.registrar_citas_calendario(p_eventos jsonb, p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  r jsonb; ids text[]; n_borradas int := 0; fila record;
begin
  r := public.registrar_citas_calendario(p_eventos);
  select coalesce(array_agg(e->>'id'), '{}') into ids
    from jsonb_array_elements(coalesce(p_eventos, '[]'::jsonb)) e
    where coalesce(e->>'id', '') <> '' and trim(coalesce(e->>'titulo', '')) ~* '^cita';
  if cardinality(ids) > 0 and p_desde is not null and p_hasta is not null then
    for fila in
      update public.citas z set estado = 'Cancelada'
        where z.calendario_evento_id is not null and z.estado is distinct from 'Cancelada'
          and z.fecha_hora >= greatest(p_desde, now()) and z.fecha_hora <= p_hasta
          and not (z.calendario_evento_id = any(ids))
        returning z.contacto_id, z.titulo, z.fecha_hora, z.calendario_evento_id
    loop
      n_borradas := n_borradas + 1;
      if fila.contacto_id is not null then
        insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto, datos)
        values (fila.contacto_id, null, 'sistema',
                'Se borró del calendario: ' || fila.titulo || ' · ' || to_char(fila.fecha_hora at time zone 'America/Bogota', 'DD/MM/YYYY HH12:MI AM') || '. Queda como cancelada.',
                jsonb_build_object('aviso', 'cita_borrada_calendario', 'evento', fila.calendario_evento_id));
      end if;
    end loop;
  end if;
  return r || jsonb_build_object('borradas_del_calendario', n_borradas);
end;
$$;
revoke all on function public.registrar_citas_calendario(jsonb, timestamptz, timestamptz) from public, anon, authenticated;
