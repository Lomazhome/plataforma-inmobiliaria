-- Correo semanal con el análisis del chat ARIA.
-- Sale cada lunes a las 7:00 a. m. de Bogotá (12:00 UTC) a lomazhome@gmail.com, con la semana
-- de lunes a domingo anterior; si no hubo conversaciones no manda nada (lo decide analisis-aria).
-- Aplicado el 16 dic 2026 con el sí de Salomón.

CREATE OR REPLACE FUNCTION public.cron_analisis_aria()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, pg_temp
AS $function$
DECLARE
  v_url text;
  v_key text;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'Faltan los secretos project_url o service_role_key';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/functions/v1/analisis-aria',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cron_analisis_aria() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('lomaz-analisis-aria', '0 12 * * 1', 'select public.cron_analisis_aria();');
