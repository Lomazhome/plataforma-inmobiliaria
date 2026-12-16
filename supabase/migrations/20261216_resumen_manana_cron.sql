-- Correo de la mañana con los seguimientos de Contactos.
-- Sale todos los días a las 7:00 a. m. de Bogotá (12:00 UTC) a lomazhome@gmail.com,
-- solo si hay algo pendiente (lo decide la función resumen-seguimientos).
-- Aplicado el 16 dic 2026 con el sí de Salomón.

CREATE OR REPLACE FUNCTION public.cron_resumen_seguimientos()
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
    url := v_url || '/functions/v1/resumen-seguimientos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cron_resumen_seguimientos() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('lomaz-resumen-manana', '0 12 * * *', 'select public.cron_resumen_seguimientos();');
