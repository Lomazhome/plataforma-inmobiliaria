-- PROPUESTA, NO APLICADA (27 dic 2026). Depende de la respuesta de Salomón a whatsapp-citas.
-- Variante A: un correo del portal ya leído NO cuenta como que alguien le escribió.
--   El lead se queda en «nuevo», Lomi le manda su primer mensaje como a cualquier lead y en el
--   historial queda la nota de que el correo estaba leído (el trazo no la toma como mensaje).
-- Variante B (lo que hay hoy, no necesita cambio en la base): el correo leído pasa el lead a
--   «contactado» y Lomi no le escribe. Con el arreglo del panel, ese lead ya no sale como atendido:
--   vuelve a «Nuevos» con el aviso de que no consta ningún mensaje, hasta que alguien confirme.
create or replace function public.lh_lead_marcar_contestado(p_id uuid, p_correo_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto, datos)
  select p_id, null, 'sistema', 'El correo del portal ya estaba leído cuando llegó a Contactos.',
         jsonb_build_object('fuente','portal','correo_leido', p_correo_id)
  where exists (select 1 from public.contactos where id = p_id and etapa = 'nuevo');
end $$;
revoke all on function public.lh_lead_marcar_contestado(uuid,text) from public, anon, authenticated;
grant execute on function public.lh_lead_marcar_contestado(uuid,text) to service_role;
