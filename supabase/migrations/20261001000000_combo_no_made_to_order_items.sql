-- ============================================================
-- Migration: un Combo nunca puede contener productos "Bajo Pedido"
-- ============================================================
-- Contexto:
--   `tshirt.made_to_order` / `cap.made_to_order` (BOOLEAN NOT NULL DEFAULT
--   FALSE, ver 20260930000000_tshirt_cap_made_to_order.sql) marcan productos
--   que se fabrican bajo pedido. El negocio pidió que una Camiseta o Gorra
--   Bajo Pedido NO pueda formar parte de ningún Combo. La capa de aplicación
--   (lib/services/combos_service.ts) valida esto antes de escribir y muestra
--   un error amigable; este trigger es la red de seguridad a nivel de base
--   de datos: aunque algo llegue a intentar el INSERT por otra vía, nunca
--   podrá quedar una fila combo_tshirt_items / combo_cap_items que apunte a
--   un producto Bajo Pedido.
--
-- Alcance:
--   1. Trigger BEFORE INSERT en combo_tshirt_items: rechaza si la camiseta
--      referida tiene made_to_order = true.
--   2. Trigger BEFORE INSERT en combo_cap_items: idem para gorras.
--
-- No incluido a propósito:
--   - No se valida en UPDATE de combo_tshirt_items/combo_cap_items:
--      `tshirt_id`/`cap_id` no se editan en una fila existente — el Admin
--      hace delete-then-insert (ver syncTshirtItems/syncCapItems en
--      combos_datasource_impl.ts), así que BEFORE INSERT cubre todo alta de
--      producto a un combo.
--   - No hay backfill ni chequeo de filas existentes: todos los productos
--      existentes tienen made_to_order = false (DEFAULT de la migración
--      anterior), así que ningún combo actual viola la regla.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.reject_made_to_order_combo_tshirt_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.tshirt
    WHERE id = NEW.tshirt_id AND made_to_order = TRUE
  ) THEN
    RAISE EXCEPTION 'No se puede agregar una camiseta Bajo Pedido a un combo (tshirt_id=%)', NEW.tshirt_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_made_to_order_combo_cap_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.cap
    WHERE id = NEW.cap_id AND made_to_order = TRUE
  ) THEN
    RAISE EXCEPTION 'No se puede agregar una gorra Bajo Pedido a un combo (cap_id=%)', NEW.cap_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS combo_tshirt_items_reject_made_to_order ON public.combo_tshirt_items;
CREATE TRIGGER combo_tshirt_items_reject_made_to_order
  BEFORE INSERT ON public.combo_tshirt_items
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_made_to_order_combo_tshirt_item();

DROP TRIGGER IF EXISTS combo_cap_items_reject_made_to_order ON public.combo_cap_items;
CREATE TRIGGER combo_cap_items_reject_made_to_order
  BEFORE INSERT ON public.combo_cap_items
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_made_to_order_combo_cap_item();

COMMIT;
