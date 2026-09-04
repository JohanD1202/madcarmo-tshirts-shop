-- ============================================================
-- SEGURIDAD — FASE 1 · H3 (HIGH)
-- Rate limiting distribuido (respaldado por Postgres) para endpoints críticos
-- ============================================================
-- Hallazgo (auditoría): NO existe rate limiting en ninguna parte de la app
-- (solo el que ya trae Supabase Auth). Esta migración crea la
-- infraestructura MÍNIMA y distribuida para limitar los endpoints críticos
-- de la Fase 1:
--   * rastreo de pedidos  (trackOrderAction  -> get_order_tracking)
--   * consulta PQRSF       (lookupPqrsfAction -> get_pqrsf_status)
--   * creación PQRSF       (submitPqrsfAction -> create_pqrsf)
--   * checkout             (startWompiPaymentAction -> prepare_wompi_payment)
--
-- POR QUÉ POSTGRES Y NO UN SERVICIO NUEVO: el proyecto no tiene
-- Redis/Upstash/KV ni ninguna infra de rate limiting. Un contador atómico
-- en la BD ya compartida (una fila por `key` + ventana) es:
--   - distribuido de verdad (una sola fuente, sirve a todas las instancias
--     serverless de Vercel; NO es memoria de proceso),
--   - sin dependencias nuevas, sin secretos nuevos, sin infra nueva,
--   - del mismo patrón que el resto del proyecto (RPC SECURITY DEFINER +
--     EXECUTE solo `service_role`, tabla en el schema `private`).
-- Si en el futuro el volumen lo exige, se puede cambiar la implementación de
-- `rate_limit_hit` (o el helper TS) por Redis sin tocar los call sites.
--
-- VENTANA FIJA (fixed window): simple, suficiente para frenar fuerza bruta
-- y spam. Cada `key` mantiene como mucho 1 fila viva (la ventana actual):
-- al entrar en una ventana nueva se borran las anteriores de esa misma key.
--
-- NO toca ninguna función/tabla/policy existente.
-- ============================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS private;

-- ------------------------------------------------------------
-- Contador. PK (key, window_start): un upsert atómico por golpe.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.rate_limit_counters (
  key          TEXT        NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits         INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

COMMENT ON TABLE private.rate_limit_counters IS 'Contadores de rate limiting (ventana fija). Una fila por (key, ventana). La escribe/limpia exclusivamente public.rate_limit_hit(). Schema private + RLS deny-all: nadie la toca vía PostgREST.';

ALTER TABLE private.rate_limit_counters ENABLE ROW LEVEL SECURITY;
-- Sin policies: igual que private.mailerlite_cron_config. Solo el propietario
-- de la función SECURITY DEFINER (y superusuario) la escribe.

-- ------------------------------------------------------------
-- rate_limit_hit(p_key, p_max, p_window_seconds)
-- ------------------------------------------------------------
-- Registra un golpe para `p_key` en la ventana actual y devuelve si está
-- permitido. `allowed = (hit_count <= p_max)` — el golpe que iguala el
-- máximo todavía pasa; el siguiente ya no. `retry_after_seconds` = segundos
-- hasta el fin de la ventana actual (0 si allowed).
--
-- Atómico frente a concurrencia: el `INSERT ... ON CONFLICT DO UPDATE
-- SET hits = c.hits + 1 RETURNING c.hits` es una sola sentencia; dos
-- peticiones simultáneas para la misma key se serializan en la fila y
-- ninguna pierde su incremento. El alias `c` sobre la tabla destino evita
-- toda ambigüedad con los parámetros OUT de la función.
--
-- Autolimpieza: al entrar en una ventana nueva se borran las filas de ESA
-- key con ventanas anteriores (nunca crece el histórico). Barato: índice PK.
CREATE OR REPLACE FUNCTION public.rate_limit_hit(
  p_key            TEXT,
  p_max            INT,
  p_window_seconds INT
)
RETURNS TABLE (allowed BOOLEAN, hit_count INT, retry_after_seconds INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public
AS $$
DECLARE
  v_window_len   INT := GREATEST(COALESCE(p_window_seconds, 60), 1);
  v_epoch        BIGINT := floor(extract(epoch FROM now()))::BIGINT;
  v_window_start TIMESTAMPTZ := to_timestamp((v_epoch / v_window_len) * v_window_len);
  v_hits         INT;
  v_max          INT := GREATEST(COALESCE(p_max, 1), 1);
BEGIN
  IF p_key IS NULL OR length(p_key) = 0 THEN
    RAISE EXCEPTION 'rate_limit_hit: p_key es obligatorio';
  END IF;

  INSERT INTO private.rate_limit_counters AS c (key, window_start, hits)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET hits = c.hits + 1
  RETURNING c.hits INTO v_hits;

  -- Limpieza de ventanas anteriores de esta misma key (no del resto).
  DELETE FROM private.rate_limit_counters rc
  WHERE rc.key = p_key AND rc.window_start < v_window_start;

  allowed := (v_hits <= v_max);
  hit_count := v_hits;
  retry_after_seconds := CASE
    WHEN allowed THEN 0
    ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_window_start + make_interval(secs => v_window_len)) - now()))::INT)
  END;
  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.rate_limit_hit(TEXT, INT, INT) IS 'Rate limiting de ventana fija respaldado por Postgres. Registra un golpe para p_key y devuelve allowed (hit_count <= p_max), hit_count y retry_after_seconds hasta el fin de la ventana. Upsert atómico + autolimpieza de ventanas viejas de la key. SECURITY DEFINER, EXECUTE solo service_role — se invoca desde el servidor (lib/security/rate_limit.ts) con la service_role key.';

REVOKE ALL ON FUNCTION public.rate_limit_hit(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(TEXT, INT, INT) TO service_role;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   -- Permite hasta p_max, bloquea el siguiente, y se resetea al cambiar
--   -- de ventana:
--   SELECT * FROM public.rate_limit_hit('verif:test', 3, 60);  -- allowed=t hit_count=1
--   SELECT * FROM public.rate_limit_hit('verif:test', 3, 60);  -- allowed=t hit_count=2
--   SELECT * FROM public.rate_limit_hit('verif:test', 3, 60);  -- allowed=t hit_count=3
--   SELECT * FROM public.rate_limit_hit('verif:test', 3, 60);  -- allowed=f hit_count=4 retry_after>0
--   DELETE FROM private.rate_limit_counters WHERE key = 'verif:test';
--
--   -- EXECUTE revocado a anon/authenticated:
--   SELECT grantee, privilege_type FROM information_schema.routine_privileges
--   WHERE specific_schema='public' AND routine_name='rate_limit_hit';
--   -- Esperado: solo service_role.
-- ============================================================
