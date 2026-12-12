-- Inmuebles que le interesan a cada contacto (uno o varios) y qué pasó con cada uno.
-- estado: en_duda (sigue en duda) · adquirio (la adquirió) · descarto (decidió no optar por esta).
-- Lomi agrega una fila cada vez que el cliente pregunta por un inmueble; el equipo cambia el estado en la ficha.

create table if not exists public.contacto_intereses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  propiedad_id bigint not null references public.propiedades(id) on delete cascade,
  estado text not null default 'en_duda' check (estado in ('en_duda','adquirio','descarto')),
  origen text,
  unique (contacto_id, propiedad_id)
);
create index if not exists contacto_intereses_propiedad_idx on public.contacto_intereses (propiedad_id);

alter table public.contacto_intereses enable row level security;
drop policy if exists contacto_intereses_equipo_leer on public.contacto_intereses;
drop policy if exists contacto_intereses_equipo_crear on public.contacto_intereses;
drop policy if exists contacto_intereses_equipo_cambiar on public.contacto_intereses;
drop policy if exists contacto_intereses_equipo_borrar on public.contacto_intereses;
create policy contacto_intereses_equipo_leer on public.contacto_intereses for select to authenticated using (public.es_usuario_activo());
create policy contacto_intereses_equipo_crear on public.contacto_intereses for insert to authenticated with check (public.es_usuario_activo());
create policy contacto_intereses_equipo_cambiar on public.contacto_intereses for update to authenticated using (public.es_usuario_activo()) with check (public.es_usuario_activo());
create policy contacto_intereses_equipo_borrar on public.contacto_intereses for delete to authenticated using (public.es_usuario_activo());
revoke all on public.contacto_intereses from anon;

-- El inmueble de la ficha (contactos.propiedad_id) siempre queda también en la lista de intereses.
-- Nunca frena el guardado del contacto: si algo falla, se ignora.
create or replace function public.contactos_interes_sync()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  begin
    if new.propiedad_id ~ '^\d+$' and new.tipo is distinct from 'propietario'
       and exists (select 1 from public.propiedades p where p.id = new.propiedad_id::bigint) then
      insert into public.contacto_intereses (contacto_id, propiedad_id, origen)
      values (new.id, new.propiedad_id::bigint, coalesce(new.canal, new.fuente))
      on conflict (contacto_id, propiedad_id) do nothing;
    end if;
  exception when others then null;
  end;
  return new;
end; $$;
revoke all on function public.contactos_interes_sync() from public, anon, authenticated;

drop trigger if exists contactos_interes_sync_tg on public.contactos;
create trigger contactos_interes_sync_tg after insert or update of propiedad_id on public.contactos
  for each row execute function public.contactos_interes_sync();

-- Los contactos que ya tenían un inmueble en la ficha quedan con ese interés.
insert into public.contacto_intereses (contacto_id, propiedad_id, origen)
select c.id, c.propiedad_id::bigint, 'ficha'
from public.contactos c
where c.propiedad_id ~ '^\d+$' and c.tipo is distinct from 'propietario'
  and exists (select 1 from public.propiedades p where p.id = c.propiedad_id::bigint)
on conflict (contacto_id, propiedad_id) do nothing;
