-- ============================================================
-- Migration: barrido periódico de carritos abandonados -> MailerLite
-- ============================================================
-- Programa un job de pg_cron que, cada 20 minutos, hace un POST a la ruta
-- server-side de Madcarmo `/api/cron/abandoned-carts`. Esa ruta es la ÚNICA
-- que habla con MailerLite (la API key vive solo en el servidor de Next.js,
-- nunca en la base de datos). El job solo dispara el HTTP; toda la lógica
-- (definición de abandono, exclusiones, idempotencia, envío) está en
-- lib/services/abandoned_cart_mailerlite_service.ts.
--
-- SECRETOS FUERA DE GIT: el job lee la URL y el secreto de una tabla de
-- configuración (private.mailerlite_cron_config) que el operador rellena a
-- mano en el SQL Editor de Supabase (ver más abajo). Mientras esa tabla no
-- tenga una fila con ambos valores, el job es un NO-OP (no hace ninguna
-- petición). Así esta migración se puede aplicar sin exponer nada.
--
-- Requiere las extensiones pg_cron y pg_net (disponibles en Supabase).
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE SCHEMA IF NOT EXISTS private;

-- Fila única (id siempre TRUE) con la config del job. La rellena el
-- operador:
--
--   INSERT INTO private.mailerlite_cron_config (endpoint_url, cron_secret)
--   VALUES ('https://madcarmo.com/api/cron/abandoned-carts', '<CRON_SECRET>')
--   ON CONFLICT (id) DO UPDATE
--     SET endpoint_url = EXCLUDED.endpoint_url,
--         cron_secret  = EXCLUDED.cron_secret;
--
-- <CRON_SECRET> debe ser el mismo valor que la variable de entorno
-- CRON_SECRET del proyecto de Vercel (la ruta lo verifica en el header
-- `x-cron-secret`).
CREATE TABLE IF NOT EXISTS private.mailerlite_cron_config (
  id           BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  endpoint_url TEXT,
  cron_secret  TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE private.mailerlite_cron_config ENABLE ROW LEVEL SECURITY;
-- Sin policies: solo service_role / superuser. El job corre como el dueño
-- del cron (postgres), que no está sujeto a RLS.

-- Función que ejecuta el cron: lee la config y, solo si está completa, hace
-- el POST. Sin fila o con valores NULL -> no hace nada.
CREATE OR REPLACE FUNCTION private.trigger_abandoned_cart_sweep()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, extensions
AS $$
DECLARE
  v_cfg private.mailerlite_cron_config%ROWTYPE;
BEGIN
  SELECT * INTO v_cfg FROM private.mailerlite_cron_config WHERE id IS TRUE;

  IF NOT FOUND
     OR NULLIF(TRIM(v_cfg.endpoint_url), '') IS NULL
     OR NULLIF(TRIM(v_cfg.cron_secret), '') IS NULL THEN
    RAISE NOTICE 'mailerlite_cron_config sin configurar: se omite el barrido de carritos abandonados.';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url     => v_cfg.endpoint_url,
    headers => jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_cfg.cron_secret
    ),
    body    => '{}'::jsonb,
    timeout_milliseconds => 10000
  );
END;
$$;

COMMENT ON FUNCTION private.trigger_abandoned_cart_sweep() IS 'Cuerpo del job pg_cron mailerlite-abandoned-carts: hace POST a la ruta /api/cron/abandoned-carts de Madcarmo con el header x-cron-secret. NO-OP si private.mailerlite_cron_config no está configurada. La lógica real vive en Next.js (la API key de MailerLite nunca toca la base).';

-- Reprogramable: si el job ya existe (re-aplicar la migración), lo
-- reemplaza en vez de duplicarlo.
SELECT cron.unschedule('mailerlite-abandoned-carts')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mailerlite-abandoned-carts');

SELECT cron.schedule(
  'mailerlite-abandoned-carts',
  '*/20 * * * *',
  $cron$ SELECT private.trigger_abandoned_cart_sweep(); $cron$
);

COMMIT;
