-- ============================================================
-- LoMaz Home — Editor de Reels (editor-reels.html)
-- Qué crea: dos tablas pequeñas, solo de texto. Los videos NO se guardan aquí: se quedan en el aparato.
--   1. editor_reels:   la receta de cada Reel (textos, tiempos y estilo).
--   2. editor_pedidos: las correcciones que la pantalla no entiende, para que Claude las haga, y su respuesta.
-- Solo las ve el equipo de marketing. Se puede ejecutar más de una vez sin dañar nada.
-- Para deshacer: drop table public.editor_pedidos; drop table public.editor_reels;
-- ============================================================
create table if not exists public.editor_reels (
  id           uuid primary key,
  nombre       text not null default '' check (char_length(nombre) <= 120),
  receta       jsonb not null default '{}'::jsonb check (pg_column_size(receta) < 400000),
  creado_por   uuid not null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create table if not exists public.editor_pedidos (
  id           uuid primary key default gen_random_uuid(),
  reel_id      uuid not null references public.editor_reels(id) on delete cascade,
  texto        text not null check (char_length(texto) between 1 and 600),
  receta       jsonb not null check (pg_column_size(receta) < 400000),
  hoja         text check (hoja is null or (char_length(hoja) < 600000 and hoja like 'data:image/jpeg;base64,%')),
  estado       text not null default 'pendiente' check (estado in ('pendiente','lista','pregunta')),
  dicho        text,
  respuesta    jsonb,
  creado_por   uuid not null default auth.uid(),
  created_at   timestamptz not null default now(),
  resuelto_en  timestamptz
);
create index if not exists editor_pedidos_por_reel on public.editor_pedidos (reel_id, created_at desc);
create index if not exists editor_pedidos_pendientes on public.editor_pedidos (created_at) where estado = 'pendiente';

alter table public.editor_reels   enable row level security;
alter table public.editor_pedidos enable row level security;
revoke all on public.editor_reels, public.editor_pedidos from anon, authenticated;
grant select, insert, update, delete on public.editor_reels to authenticated;
grant select on public.editor_pedidos to authenticated;
grant insert (reel_id, texto, receta, hoja) on public.editor_pedidos to authenticated;   -- la respuesta solo la escribe Claude

drop policy if exists "editor_reels_equipo" on public.editor_reels;
create policy "editor_reels_equipo" on public.editor_reels for all to authenticated
  using ((select public.es_equipo_marketing(auth.uid()))) with check ((select public.es_equipo_marketing(auth.uid())));
drop policy if exists "editor_pedidos_leer" on public.editor_pedidos;
create policy "editor_pedidos_leer" on public.editor_pedidos for select to authenticated using ((select public.es_equipo_marketing(auth.uid())));
drop policy if exists "editor_pedidos_pedir" on public.editor_pedidos;
create policy "editor_pedidos_pedir" on public.editor_pedidos for insert to authenticated with check ((select public.es_equipo_marketing(auth.uid())));
