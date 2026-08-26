-- ============================================================
-- Migration: orders — columnas del cupón de descuento aplicado
-- ============================================================
-- Contexto:
--   Snapshot del cupón realmente aplicado a este pedido, mismo patrón que
--   orders.newsletter_discount/newsletter_discount_percentage (ver
--   20260821000000_newsletter_first_purchase_discount.sql): valores
--   congelados al momento de la compra, no una referencia viva a
--   discount_codes (si el código cambia de % después, los pedidos
--   históricos siguen mostrando lo que realmente se cobró).
--
--   discount_code_id SÍ es una FK viva (a diferencia de
--   newsletter_discount_percentage, que no la tiene) porque
--   discount_code_redemptions.order_id ya referencia orders — tener el id
--   acá además permite, a futuro, un JOIN directo desde Admin -> Pedidos
--   sin pasar por discount_code_redemptions. ON DELETE SET NULL: un pedido
--   nunca debe desaparecer ni bloquear el borrado de un discount_code
--   (que hoy no tiene UI de borrado, pero no hay motivo para acoplar eso
--   acá).
-- ============================================================

BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount_code_id UUID REFERENCES public.discount_codes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS discount_code TEXT,
  ADD COLUMN IF NOT EXISTS discount_code_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_code_amount >= 0),
  ADD COLUMN IF NOT EXISTS discount_code_percentage SMALLINT;

COMMENT ON COLUMN public.orders.discount_code_id IS 'Cupón de descuento aplicado a este pedido (ver discount_codes), o NULL si no se usó ninguno. Calculado y verificado exclusivamente server-side dentro de prepare_wompi_payment/finalize_wompi_payment_attempt, nunca confiado del cliente.';
COMMENT ON COLUMN public.orders.discount_code IS 'Snapshot del texto del código (ej. "MADCARMO10") tal como se aplicó — independiente de si discount_codes.code cambia después.';
COMMENT ON COLUMN public.orders.discount_code_amount IS 'Monto del descuento del cupón aplicado a este pedido (0 si no aplicó ninguno).';
COMMENT ON COLUMN public.orders.discount_code_percentage IS 'Snapshot del % aplicado al momento de la compra (NULL si el cupón no era de tipo percentage, o si no se usó ninguno).';

COMMIT;
