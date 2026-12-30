-- Memoria de lo que LoMaz Home envía a cada aviso de Metrocuadrado y Finca Raíz.
-- «enviado» son las características que salieron de la ficha; «antes» es el aviso como estaba en el portal
-- justo antes de actualizarlo (sirve de copia para deshacer). Así, al actualizar, se conserva lo que se puso
-- a mano en el portal. Solo la leen y escriben las funciones del servidor.
create table if not exists public.portal_envios (
  id bigint generated always as identity primary key,
  propiedad_id bigint not null references public.propiedades(id) on delete cascade,
  portal text not null check (portal in ('metrocuadrado', 'fincaraiz')),
  aviso text not null,
  enviado jsonb,
  antes jsonb,
  creado_en timestamptz not null default now()
);
create index if not exists portal_envios_aviso_idx on public.portal_envios (propiedad_id, portal, aviso, id desc);
alter table public.portal_envios enable row level security;
revoke all on public.portal_envios from anon, authenticated;
