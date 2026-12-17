-- Regla de Salomón: si el correo del portal ya está leído, Angélica ya le contestó.
-- La rutina pasa p_leido = true y el lead entra como «contactado», con el seguimiento del día 0 hecho.
create or replace function public.lh_lead_marcar_contestado(p_id uuid, p_correo_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.contactos set etapa = 'contactado' where id = p_id and etapa = 'nuevo';
  if found then
    update public.contacto_seguimientos set hecho_at = now()
      where contacto_id = p_id and dia = 0 and hecho_at is null;
    insert into public.contacto_actividades (contacto_id, usuario_id, tipo, texto, datos)
    values (p_id, null, 'sistema', 'Angélica ya le escribió (el correo del portal estaba leído).',
            jsonb_build_object('fuente','portal','correo_leido', p_correo_id));
  end if;
end $$;
revoke all on function public.lh_lead_marcar_contestado(uuid,text) from public, anon, authenticated;
grant execute on function public.lh_lead_marcar_contestado(uuid,text) to service_role;

-- Uso (rutina de leads, con service_role):
--   select public.registrar_lead_portal(...);              -- devuelve contacto_id
--   select public.lh_lead_marcar_contestado(<contacto_id>, '<correo_id>');  -- solo si el correo ya está leído
