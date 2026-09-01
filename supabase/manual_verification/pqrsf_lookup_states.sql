-- ============================================================
-- Verificación manual — PQRSF: radicado PQRSF-MDC-, estados
-- forward-only y consulta pública de estado
-- ============================================================
-- NO es una migración. Pégalo en el SQL Editor de Supabase DESPUÉS de aplicar:
--   20261007000000_pqrsf_system.sql
--   20261008000000_pqrsf_lookup_states_and_radicado_format.sql
--
-- Todo corre dentro de una transacción que termina en ROLLBACK: no deja
-- datos de prueba. Los RAISE NOTICE sí quedan en el panel de resultados.
--
-- Cubre: prefijo PQRSF-MDC- e incremento, forward-only (avance permitido,
-- retroceso / salto / reapertura rechazados), y que get_pqrsf_status exige la
-- pareja identificación + radicado y no filtra columnas sensibles.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_id       UUID;
  v_rad_1    TEXT;
  v_rad_2    TEXT;
  v_lookup   JSONB;
BEGIN
  -- ----------------------------------------------------------
  -- 1. Radicado nuevo con prefijo PQRSF-MDC- e incremental
  -- ----------------------------------------------------------
  SELECT id, radicado INTO v_id, v_rad_1
  FROM public.create_pqrsf(
    'Juan Pérez', 'CC', '123456789', 'juan@example.com', '3001234567',
    'reclamo', 'Pedido incompleto', 'Falta un producto',
    'Pedí dos camisetas y llegó solo una.', NULL
  );
  SELECT radicado INTO v_rad_2
  FROM public.create_pqrsf(
    'Ana Gómez', 'TI', '1000000001', 'ana@example.com', '3009999999',
    'felicitacion', 'Otro', 'Excelente servicio', 'Todo llegó perfecto, gracias.', NULL
  );

  ASSERT v_rad_1 ~ '^PQRSF-MDC-\d{4,}$', format('Prefijo inesperado: %s', v_rad_1);
  ASSERT v_rad_2 ~ '^PQRSF-MDC-\d{4,}$', format('Prefijo inesperado: %s', v_rad_2);
  ASSERT
    (regexp_replace(v_rad_2, '\D', '', 'g'))::BIGINT
      = (regexp_replace(v_rad_1, '\D', '', 'g'))::BIGINT + 1,
    format('El radicado no incrementó de a 1: %s -> %s', v_rad_1, v_rad_2);
  RAISE NOTICE 'OK  1 — radicado PQRSF-MDC-XXXX, único e incremental (%, %)', v_rad_1, v_rad_2;

  -- ----------------------------------------------------------
  -- 2. Avance permitido: recibida -> en_revision -> respondida -> cerrada
  -- ----------------------------------------------------------
  UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id;
  UPDATE public.pqrsf SET status = 'respondida'  WHERE id = v_id;
  UPDATE public.pqrsf SET status = 'cerrada'     WHERE id = v_id;
  ASSERT (SELECT status FROM public.pqrsf WHERE id = v_id) = 'cerrada', 'No avanzó hasta cerrada';
  RAISE NOTICE 'OK  2 — avance recibida -> en_revision -> respondida -> cerrada';

  -- ----------------------------------------------------------
  -- 3. 'cerrada' es terminal: no se puede reabrir
  -- ----------------------------------------------------------
  BEGIN
    UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id;
    RAISE EXCEPTION 'FALLO 3 — se pudo reabrir una PQRSF cerrada';
  EXCEPTION WHEN others THEN
    ASSERT SQLERRM LIKE '%no permitida%', format('Error inesperado en 3: %s', SQLERRM);
    RAISE NOTICE 'OK  3 — "cerrada" es terminal';
  END;

  -- ----------------------------------------------------------
  -- 4. Retroceso rechazado (respondida -> en_revision)
  -- ----------------------------------------------------------
  DECLARE
    v_id2 UUID;
  BEGIN
    SELECT id INTO v_id2 FROM public.create_pqrsf(
      'Test', 'CC', '999888777', 't@example.com', '3001112222',
      'peticion', 'Otro', 'Asunto', 'Detalle suficientemente largo.', NULL
    );
    UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id2;
    UPDATE public.pqrsf SET status = 'respondida'  WHERE id = v_id2;
    BEGIN
      UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id2;
      RAISE EXCEPTION 'FALLO 4 — se pudo retroceder de respondida a en_revision';
    EXCEPTION WHEN others THEN
      ASSERT SQLERRM LIKE '%no permitida%', format('Error inesperado en 4: %s', SQLERRM);
      RAISE NOTICE 'OK  4 — retroceso respondida -> en_revision rechazado';
    END;

    -- ------------------------------------------------------
    -- 5. Salto rechazado (en_revision -> cerrada, sin pasar por respondida)
    --    (v_id2 quedó en 'respondida'; se prueba con uno nuevo)
    -- ------------------------------------------------------
    DECLARE
      v_id3 UUID;
    BEGIN
      SELECT id INTO v_id3 FROM public.create_pqrsf(
        'Test3', 'CC', '111222333', 't3@example.com', '3004445555',
        'queja', 'Otro', 'Asunto', 'Detalle suficientemente largo.', NULL
      );
      UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id3;
      BEGIN
        UPDATE public.pqrsf SET status = 'cerrada' WHERE id = v_id3;
        RAISE EXCEPTION 'FALLO 5 — se pudo saltar de en_revision a cerrada';
      EXCEPTION WHEN others THEN
        ASSERT SQLERRM LIKE '%no permitida%', format('Error inesperado en 5: %s', SQLERRM);
        RAISE NOTICE 'OK  5 — salto en_revision -> cerrada rechazado';
      END;
    END;
  END;

  -- ----------------------------------------------------------
  -- 6. get_pqrsf_status: exige la pareja y devuelve solo el whitelist
  -- ----------------------------------------------------------
  -- Pareja correcta -> devuelve la PQRSF
  v_lookup := public.get_pqrsf_status('123456789', v_rad_1);
  ASSERT v_lookup IS NOT NULL, 'Pareja correcta no devolvió nada';
  ASSERT v_lookup ? 'radicado' AND v_lookup ? 'status' AND v_lookup ? 'details',
    'Faltan campos esperados en el resultado';
  ASSERT NOT (v_lookup ? 'full_name') AND NOT (v_lookup ? 'email')
     AND NOT (v_lookup ? 'phone') AND NOT (v_lookup ? 'document_number')
     AND NOT (v_lookup ? 'id') AND NOT (v_lookup ? 'profile_id'),
    'El resultado filtró una columna sensible';
  RAISE NOTICE 'OK  6a — pareja correcta devuelve solo el whitelist';

  -- Solo radicado (identificación equivocada) -> NULL
  ASSERT public.get_pqrsf_status('000000000', v_rad_1) IS NULL,
    'Devolvió datos con identificación incorrecta';
  -- Solo identificación (radicado equivocado) -> NULL
  ASSERT public.get_pqrsf_status('123456789', 'PQRSF-MDC-999999') IS NULL,
    'Devolvió datos con radicado incorrecto';
  -- Campos vacíos -> NULL
  ASSERT public.get_pqrsf_status('', v_rad_1) IS NULL, 'Aceptó identificación vacía';
  ASSERT public.get_pqrsf_status('123456789', '') IS NULL, 'Aceptó radicado vacío';
  RAISE NOTICE 'OK  6b — exige identificación + radicado exactos';

  RAISE NOTICE '--- Todas las verificaciones PQRSF (lookup/estados) pasaron ---';
END $$;

ROLLBACK;
