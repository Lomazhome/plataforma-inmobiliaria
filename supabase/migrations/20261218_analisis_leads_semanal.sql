-- Análisis semanal de leads (supabase/functions/analisis-leads).
-- Tabla con los números de cada semana (sin datos de clientes) para comparar con la siguiente.
-- Solo la usa la función con la llave de servicio: RLS activado y sin políticas.
create table if not exists public.analisis_leads_semanal (
  semana_desde date primary key,
  semana_hasta date not null,
  datos jsonb not null,
  consejos jsonb,
  created_at timestamptz not null default now()
);
alter table public.analisis_leads_semanal enable row level security;
revoke all on public.analisis_leads_semanal from anon, authenticated;

create or replace function public.cron_analisis_leads()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_url text;
  v_key text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  if v_url is null or v_key is null then
    raise notice 'Faltan los secretos project_url o service_role_key';
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/analisis-leads',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.cron_analisis_leads() from public, anon, authenticated;

-- Lunes 7:10 a. m. de Bogotá (12:10 UTC), después del análisis de ARIA.
select cron.schedule('lomaz-analisis-leads', '10 12 * * 1', 'select public.cron_analisis_leads();');
