-- ============================================================
-- Migration: tags.display_order — habilita el CRUD admin de etiquetas
-- ============================================================
-- Contexto:
--   20260729000001_tshirt_tags.sql dejó `tags` deliberadamente sin
--   `display_order` porque todavía no existía un CRUD admin (solo lectura +
--   asignación desde el formulario de camiseta). Ahora sí: se agrega la
--   columna que controla el orden de aparición de las etiquetas en el
--   frontend (dropdown del header, filtros de tienda), con una restricción
--   UNIQUE para evitar posiciones duplicadas (mismo contrato que le pidió el
--   admin al crear/editar una etiqueta).
--
-- Backfill:
--   Las 8 etiquetas semilla no tienen un orden todavía, así que se
--   numeran 1..N por nombre (alfabético) antes de aplicar NOT NULL + UNIQUE,
--   evitando que la restricción falle sobre datos existentes.
-- ============================================================

BEGIN;

ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS display_order INTEGER;

WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY name) AS rn
  FROM public.tags
  WHERE display_order IS NULL
)
UPDATE public.tags t
SET display_order = ordered.rn
FROM ordered
WHERE t.id = ordered.id;

ALTER TABLE public.tags ALTER COLUMN display_order SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tags_display_order_key'
  ) THEN
    ALTER TABLE public.tags ADD CONSTRAINT tags_display_order_key UNIQUE (display_order);
  END IF;
END $$;

COMMIT;
