-- ============================================================
-- Verificación manual — Sistema PQRSF
-- ============================================================
-- NO es una migración. Pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar:
--   20261007000000_pqrsf_system.sql
--
-- Todo corre dentro de una transacción que termina en ROLLBACK: no deja
-- datos de prueba (los RAISE NOTICE sí quedan en el panel de resultados).
--
-- Cubre: formato y unicidad del radicado, incremento secuencial,
-- inmutabilidad del radicado y del contenido, CHECK de case_type/status,
-- valor inicial 'recibida', cambio de estado válido, rechazo de estado
-- inexistente, relación opcional con pedido, y que create_pqrsf sea la
-- única vía de inserción.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_rad_1     TEXT;
  v_rad_2     TEXT;
  v_id_1      UUID;
  v_seq_start BIGINT;
BEGIN
  -- Deja la secuencia en un punto conocido para que las asserts de formato
  -- sean deterministas dentro de esta transacción (se revierte con el
  -- ROLLBACK final).
  v_seq_start := nextval('public.pqrsf_radicado_seq');

  -- ----------------------------------------------------------
  -- 1. create_pqrsf genera radicado con formato PQRS-MDC-XXXX
  --    y es incremental
  -- ----------------------------------------------------------
  SELECT id, radicado INTO v_id_1, v_rad_1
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

  ASSERT v_rad_1 ~ '^PQRS-MDC-\d{4,}$', format('Formato de radicado inesperado: %s', v_rad_1);
  ASSERT v_rad_2 ~ '^PQRS-MDC-\d{4,}$', format('Formato de radicado inesperado: %s', v_rad_2);
  ASSERT v_rad_1 <> v_rad_2, 'Dos PQRSF obtuvieron el mismo radicado';
  ASSERT
    (regexp_replace(v_rad_2, '\D', '', 'g'))::BIGINT
      = (regexp_replace(v_rad_1, '\D', '', 'g'))::BIGINT + 1,
    format('El radicado no incrementó de a 1: %s -> %s', v_rad_1, v_rad_2);
  RAISE NOTICE 'OK  1 — radicado con formato PQRS-MDC-XXXX, único e incremental (%, %)', v_rad_1, v_rad_2;

  -- ----------------------------------------------------------
  -- 2. Estado inicial 'recibida'
  -- ----------------------------------------------------------
  ASSERT (SELECT status FROM public.pqrsf WHERE id = v_id_1) = 'recibida',
    'El estado inicial de una PQRSF nueva no es "recibida"';
  RAISE NOTICE 'OK  2 — estado inicial "recibida"';

  -- ----------------------------------------------------------
  -- 3. Cambio de estado válido
  -- ----------------------------------------------------------
  UPDATE public.pqrsf SET status = 'en_revision' WHERE id = v_id_1;
  ASSERT (SELECT status FROM public.pqrsf WHERE id = v_id_1) = 'en_revision',
    'No se pudo cambiar el estado a "en_revision"';
  RAISE NOTICE 'OK  3 — cambio de estado a "en_revision"';

  -- ----------------------------------------------------------
  -- 4. Estado inexistente rechazado por el CHECK
  -- ----------------------------------------------------------
  BEGIN
    UPDATE public.pqrsf SET status = 'archivada_pirata' WHERE id = v_id_1;
    RAISE EXCEPTION 'FALLO 4 — se aceptó un estado inexistente';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK  4 — estado inexistente rechazado por pqrsf_status_check';
  END;

  -- ----------------------------------------------------------
  -- 5. case_type inexistente rechazado
  -- ----------------------------------------------------------
  BEGIN
    PERFORM public.create_pqrsf(
      'X', 'CC', '123456789', 'x@example.com', '3001234567',
      'no_existe', 'Otro', 'A', 'Detalle suficientemente largo.', NULL
    );
    RAISE EXCEPTION 'FALLO 5 — se aceptó un case_type inexistente';
  EXCEPTION WHEN others THEN
    ASSERT SQLERRM LIKE '%Tipo de caso inválido%' OR SQLERRM LIKE '%pqrsf_case_type_check%',
      format('Error inesperado en 5: %s', SQLERRM);
    RAISE NOTICE 'OK  5 — case_type inexistente rechazado';
  END;

  -- ----------------------------------------------------------
  -- 6. Radicado inmutable
  -- ----------------------------------------------------------
  BEGIN
    UPDATE public.pqrsf SET radicado = 'PQRS-MDC-9999' WHERE id = v_id_1;
    RAISE EXCEPTION 'FALLO 6 — se pudo editar el radicado';
  EXCEPTION WHEN others THEN
    ASSERT SQLERRM LIKE '%inmutable%', format('Error inesperado en 6: %s', SQLERRM);
    RAISE NOTICE 'OK  6 — radicado inmutable';
  END;

  -- ----------------------------------------------------------
  -- 7. Contenido del caso inmutable (solo status es editable)
  -- ----------------------------------------------------------
  BEGIN
    UPDATE public.pqrsf SET details = 'editado a mano' WHERE id = v_id_1;
    RAISE EXCEPTION 'FALLO 7 — se pudo editar el contenido de la PQRSF';
  EXCEPTION WHEN others THEN
    ASSERT SQLERRM LIKE '%inmutable%', format('Error inesperado en 7: %s', SQLERRM);
    RAISE NOTICE 'OK  7 — contenido del caso inmutable';
  END;

  -- ----------------------------------------------------------
  -- 8. INSERT directo sin radicado -> el trigger igual lo asigna
  --    (nadie puede "reservar" un radicado propio)
  -- ----------------------------------------------------------
  DECLARE
    v_forced TEXT;
  BEGIN
    INSERT INTO public.pqrsf (
      full_name, document_type, document_number, email, phone,
      case_type, reason, subject, details, radicado
    ) VALUES (
      'Directo', 'CC', '123456789', 'd@example.com', '3001234567',
      'peticion', 'Otro', 'Asunto', 'Detalle suficientemente largo.', 'PQRS-MDC-0001'
    )
    RETURNING radicado INTO v_forced;
    ASSERT v_forced <> 'PQRS-MDC-0001', 'El trigger no ignoró el radicado provisto en el INSERT';
    RAISE NOTICE 'OK  8 — el radicado provisto en el INSERT se ignora (trigger manda): %', v_forced;
  END;

  RAISE NOTICE '--- Todas las verificaciones PQRSF pasaron ---';
END $$;

ROLLBACK;

-- ============================================================
-- Verificación de RLS (fuera del bloque anterior; requiere fijar el rol)
-- ============================================================
-- Con un rol anónimo, un SELECT/UPDATE directo sobre public.pqrsf NO debe
-- devolver ni tocar filas (solo create_pqrsf está permitido). Ejecuta esto
-- por separado:
--
--   SET LOCAL ROLE anon;
--   SELECT count(*) FROM public.pqrsf;              -- espera 0 filas visibles
--   -- create_pqrsf sí funciona para anon:
--   SELECT * FROM public.create_pqrsf('Invitada','CC','123456789',
--     'inv@example.com','3001234567','sugerencia','Otro','Idea',
--     'Sugerencia con suficiente detalle.', NULL);  -- devuelve id + radicado
--   RESET ROLE;
