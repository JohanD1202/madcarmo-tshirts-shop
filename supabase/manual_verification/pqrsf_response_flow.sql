-- ============================================================
-- Verificación manual: PQRSF — respuesta al cliente + drop order_id
-- (migración 20261010000001). Ejecutar en un entorno de PRUEBA.
-- ============================================================
-- Prerrequisitos: 20261007000000, 20261008000000 y 20261010000001 aplicadas.

-- 1. La columna order_id ya no existe.
SELECT NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'pqrsf' AND column_name = 'order_id'
) AS order_id_dropped_ok;

-- 2. create_pqrsf ahora tiene 9 parámetros (sin p_order_id).
SELECT pg_get_function_identity_arguments(oid) AS create_pqrsf_args
FROM pg_proc WHERE proname = 'create_pqrsf';

-- 3. Existe la bitácora y tiene una fila por PQRSF previa (backfill).
SELECT
  (SELECT COUNT(*) FROM public.pqrsf)               AS pqrsf_rows,
  (SELECT COUNT(DISTINCT pqrsf_id) FROM public.pqrsf_status_history) AS history_covered;

-- 4. Tomar una PQRSF de prueba y llevarla a 'en_revision'.
--    (sustituir :rad por un radicado real)
-- UPDATE public.pqrsf SET status = 'en_revision'
-- WHERE radicado = :'rad' AND status = 'recibida';

-- 5. Intento PROHIBIDO: marcar 'respondida' a mano sin respuesta -> debe fallar.
-- UPDATE public.pqrsf SET status = 'respondida'
-- WHERE radicado = :'rad';
-- EXPECT: ERROR 'No se puede marcar una PQRSF como Respondida sin una respuesta registrada...'

-- 6. Camino correcto: respond_pqrsf (como admin) -> guarda respuesta + pasa a 'respondida'.
-- SELECT public.respond_pqrsf(
--   (SELECT id FROM public.pqrsf WHERE radicado = :'rad'),
--   'Hemos revisado tu caso. La solución es ...'
-- );
-- SELECT status, response_message IS NOT NULL AS has_response, responded_at, responded_by
-- FROM public.pqrsf WHERE radicado = :'rad';
-- EXPECT: status = 'respondida', has_response = true, responded_at/by no nulos.

-- 7. respond_pqrsf sobre una PQRSF que NO está en 'en_revision' -> debe fallar.
-- SELECT public.respond_pqrsf((SELECT id FROM public.pqrsf WHERE radicado = :'rad'), 'otra vez');
-- EXPECT: ERROR 'Solo puedes responder una PQRSF que esté En revisión...'

-- 8. La respuesta registrada es inmutable.
-- UPDATE public.pqrsf SET response_message = 'editada' WHERE radicado = :'rad';
-- EXPECT: ERROR 'La respuesta enviada al cliente no puede modificarse'

-- 9. Historial: recibida -> en_revision -> respondida.
-- SELECT previous_status, status, created_at
-- FROM public.pqrsf_status_history
-- WHERE pqrsf_id = (SELECT id FROM public.pqrsf WHERE radicado = :'rad')
-- ORDER BY created_at;
