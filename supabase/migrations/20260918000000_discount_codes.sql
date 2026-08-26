-- ============================================================
-- Migration: sistema de cupones de descuento (discount_codes)
-- ============================================================
-- Contexto:
--   Reemplaza el mecanismo actual de "descuento automático de primera
--   compra del Newsletter" (ver 20260821000000_newsletter_first_purchase_discount.sql)
--   por un cupón explícito que el comprador debe ingresar en Checkout.
--   El primer y único código hoy es MADCARMO10 (10%), entregado por
--   MailerLite en el correo de bienvenida que dispara la confirmación del
--   Newsletter (ver lib/newsletter/mailerlite_client.ts) — pero el
--   registro en el Newsletter y la redención del cupón son conceptos
--   completamente separados: esta tabla no sabe nada de
--   newsletter_subscribers, y validar/redimir un código nunca consulta esa
--   tabla.
--
--   Diseño extensible a propósito (ver requisito "posteriormente se creará
--   una sección de Admin para crear/editar/activar/desactivar códigos"),
--   pero SIN esa UI todavía:
--     - discount_type ('percentage' | 'fixed_amount'): mismo dominio que ya
--       usa `promotions.discount_type` (20260727000002 y siguientes) — se
--       reutiliza el mismo vocabulario en vez de inventar uno nuevo, aunque
--       MADCARMO10 solo usa 'percentage' por ahora.
--     - active/starts_at/ends_at: mismo patrón que `promotions` (activar/
--       desactivar y ventana de vigencia) para que un futuro código con
--       fecha de expiración no requiera otra migración.
--     - code es UNIQUE case-insensitive (upper(code)): "MADCARMO10",
--       "madcarmo10" y "MadCarmo10" son el mismo código.
--
--   discount_code_redemptions es el ledger de redenciones reales — separado
--   de discount_codes (igual que newsletter_subscribers está separado de
--   newsletter_confirmation_tokens): una fila acá significa "esta compra,
--   de este email, ya consumió este código", nunca "alguien lo intentó".
--   Solo se inserta dentro de finalize_wompi_payment_attempt, atómicamente
--   con la creación del pedido (ver siguiente migración) — jamás al
--   aplicar el cupón en el checkout ni al iniciar el pago.
--
--   Protección contra doble redención (requisito 10/13, "atómica, segura
--   contra doble click/pestañas/reintentos/webhook duplicado"): el mismo
--   mecanismo que ya usa orders_one_newsletter_discount_per_paid_email — un
--   índice ÚNICO real de Postgres sobre (discount_code_id,
--   lower(trim(customer_email))), no una comprobación de aplicación. Dos
--   finalizaciones concurrentes para el mismo email+código compiten por la
--   misma clave; la segunda falla con unique_violation dentro del mismo
--   bloque BEGIN/EXCEPTION que ya protege la creación del pedido en
--   finalize_wompi_payment_attempt — se captura como cualquier otro fallo
--   inesperado de ese bloque (status='error', reintentable, sin liberar la
--   reserva de stock de inmediato — ver 20260911000000), sin necesidad de
--   un estado terminal nuevo: un reintento de la MISMA condición de carrera
--   vuelve a fallar exactamente igual hasta que la reserva expira por TTL y
--   cae en 'stock_conflict', que ya requiere revisión manual — ningún caso
--   nuevo de "stock/cupón reservado para siempre".
--
--   Sin RLS pública en ninguna de las dos tablas (mismo patrón que
--   payment_attempts/newsletter_subscribers): todo el acceso pasa por las
--   funciones SECURITY DEFINER de abajo o por finalize_wompi_payment_attempt
--   (service_role). No hay ningún flujo que necesite un SELECT/INSERT
--   directo vía PostgREST.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. DISCOUNT_CODES
-- ============================================================
CREATE TABLE public.discount_codes (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code              TEXT NOT NULL,
  discount_type     TEXT NOT NULL DEFAULT 'percentage' CHECK (discount_type IN ('percentage', 'fixed_amount')),
  discount_value    NUMERIC NOT NULL CHECK (discount_value > 0),
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at         TIMESTAMPTZ,
  ends_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX discount_codes_code_key ON public.discount_codes (upper(code));

COMMENT ON TABLE public.discount_codes IS 'Catálogo de códigos de descuento (hoy solo MADCARMO10). Diseño extensible para una futura UI de Admin (crear/editar/activar/reglas) que todavía no existe. Sin RLS pública: solo accesible vía evaluate_discount_code/validate_discount_code/prepare_wompi_payment (SECURITY DEFINER).';
COMMENT ON COLUMN public.discount_codes.code IS 'Case-insensitive (ver índice upper(code)) — se compara siempre normalizado a mayúsculas.';
COMMENT ON COLUMN public.discount_codes.discount_type IS 'Mismo dominio que promotions.discount_type. Hoy solo se usa "percentage".';
COMMENT ON COLUMN public.discount_codes.starts_at IS 'NULL = sin fecha de inicio (vigente desde siempre). Sin uso hoy (MADCARMO10 no tiene ventana), preparado para códigos futuros.';
COMMENT ON COLUMN public.discount_codes.ends_at IS 'NULL = sin fecha de expiración. Sin uso hoy, preparado para códigos futuros.';

ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
-- Sin CREATE POLICY a propósito — ver cabecera de esta migración.

DROP TRIGGER IF EXISTS set_discount_codes_updated_at ON public.discount_codes;

CREATE TRIGGER set_discount_codes_updated_at
BEFORE UPDATE ON public.discount_codes
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Único código soportado por ahora (ver requisito 4). ON CONFLICT DO
-- NOTHING: si esta migración se reaplica en un entorno donde ya existe
-- (no debería pasar con migraciones versionadas, pero es la misma
-- precaución que ya usa 20260821000000 al sembrar newsletter_settings).
INSERT INTO public.discount_codes (code, discount_type, discount_value, active)
VALUES ('MADCARMO10', 'percentage', 10, TRUE)
ON CONFLICT DO NOTHING;


-- ============================================================
-- 2. DISCOUNT_CODE_REDEMPTIONS — ledger de redenciones reales
-- ============================================================
CREATE TABLE public.discount_code_redemptions (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  discount_code_id     UUID NOT NULL REFERENCES public.discount_codes(id),
  order_id             UUID NOT NULL REFERENCES public.orders(id),
  customer_email       TEXT NOT NULL,
  discount_percentage  SMALLINT,
  discount_amount      NUMERIC(10,2) NOT NULL CHECK (discount_amount >= 0),
  redeemed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A lo sumo UNA redención por (código, email) — el propio motor de índices
-- de Postgres es la garantía atómica contra doble redención concurrente
-- (ver cabecera de esta migración), igual que
-- orders_one_newsletter_discount_per_paid_email.
CREATE UNIQUE INDEX discount_code_redemptions_code_email_key
  ON public.discount_code_redemptions (discount_code_id, lower(trim(customer_email)));

-- Un pedido nunca puede tener dos redenciones (el checkout de Madcarmo solo
-- admite un código a la vez, ver requisito 5) — defensa adicional, nunca
-- alcanzada en la práctica porque finalize_wompi_payment_attempt inserta
-- como mucho una fila por pedido.
CREATE UNIQUE INDEX discount_code_redemptions_order_id_key
  ON public.discount_code_redemptions (order_id);

CREATE INDEX idx_discount_code_redemptions_discount_code_id
  ON public.discount_code_redemptions (discount_code_id);

COMMENT ON TABLE public.discount_code_redemptions IS 'Ledger de redenciones reales de un código de descuento — una fila significa "esta compra, de este email, ya consumió este código". Solo se inserta dentro de finalize_wompi_payment_attempt, atómicamente con la creación del pedido, nunca al aplicar el cupón en el checkout ni al iniciar el pago con Wompi. Sin RLS pública.';
COMMENT ON COLUMN public.discount_code_redemptions.customer_email IS 'Identidad de redención: email del checkout (invitado o autenticado, ver orders.customer_email) — nunca profile_id, porque el checkout admite compra como invitado.';
COMMENT ON COLUMN public.discount_code_redemptions.discount_percentage IS 'Snapshot del % aplicado en el momento de la compra (NULL si el código era discount_type=fixed_amount). No es una referencia viva a discount_codes.discount_value: si el código cambia después, esta fila sigue reflejando lo que realmente se cobró.';

ALTER TABLE public.discount_code_redemptions ENABLE ROW LEVEL SECURITY;
-- Sin CREATE POLICY a propósito — ver cabecera de esta migración.


-- ============================================================
-- 3. EVALUATE_DISCOUNT_CODE — lógica de elegibilidad, un solo lugar
-- ============================================================
-- Reutilizada tanto por validate_discount_code (preview pública para el
-- botón "APLICAR") como por prepare_wompi_payment (verificación
-- autoritativa al iniciar el pago) — evita duplicar la regla de
-- elegibilidad en dos lugares (requisito "no dupliques lógica").
-- Nunca redime nada: solo responde "¿es válido, y por qué no si no lo es?".
CREATE OR REPLACE FUNCTION public.evaluate_discount_code(p_code TEXT, p_email TEXT)
RETURNS TABLE (
  is_valid          BOOLEAN,
  reason            TEXT, -- 'ok' | 'empty' | 'invalid_email' | 'not_found' | 'already_redeemed'
  discount_code_id  UUID,
  code              TEXT,
  discount_type     TEXT,
  discount_value    NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code_normalized   TEXT := upper(trim(COALESCE(p_code, '')));
  v_email_lower       TEXT := lower(trim(COALESCE(p_email, '')));
  v_row               public.discount_codes%ROWTYPE;
  v_already_redeemed  BOOLEAN;
BEGIN
  IF v_code_normalized = '' THEN
    RETURN QUERY SELECT FALSE, 'empty'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::NUMERIC;
    RETURN;
  END IF;

  IF v_email_lower = '' THEN
    RETURN QUERY SELECT FALSE, 'invalid_email'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::NUMERIC;
    RETURN;
  END IF;

  -- discount_codes.code calificado a propósito: RETURNS TABLE (..., code TEXT, ...)
  -- crea una variable OUT implícita llamada `code` visible en toda esta
  -- función (mismo problema, mismo mecanismo, que ya documentó y corrigió
  -- 20260816000000_fix_checkout_order_reference_ambiguity.sql para
  -- create_checkout_order) — sin calificar, `WHERE upper(code) = ...` sería
  -- ambiguo entre esa variable OUT y la columna real de la tabla.
  SELECT * INTO v_row FROM public.discount_codes WHERE upper(discount_codes.code) = v_code_normalized;

  -- Inactivo/fuera de ventana se trata igual que "no existe" (mismo
  -- mensaje genérico "Código de descuento no válido" en el cliente) — no
  -- hay ningún requisito de distinguir esos casos para el comprador, y no
  -- vale la pena filtrar información sobre códigos desactivados.
  IF v_row.id IS NULL
     OR NOT v_row.active
     OR (v_row.starts_at IS NOT NULL AND v_row.starts_at > NOW())
     OR (v_row.ends_at IS NOT NULL AND v_row.ends_at < NOW()) THEN
    RETURN QUERY SELECT FALSE, 'not_found'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::NUMERIC;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.discount_code_redemptions r
    WHERE r.discount_code_id = v_row.id AND lower(trim(r.customer_email)) = v_email_lower
  ) INTO v_already_redeemed;

  IF v_already_redeemed THEN
    RETURN QUERY SELECT FALSE, 'already_redeemed'::TEXT, v_row.id, v_row.code, v_row.discount_type, v_row.discount_value;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, 'ok'::TEXT, v_row.id, v_row.code, v_row.discount_type, v_row.discount_value;
END;
$$;

COMMENT ON FUNCTION public.evaluate_discount_code IS 'Única fuente de verdad de elegibilidad de un código de descuento para un email — usada tanto por validate_discount_code (preview del checkout) como por prepare_wompi_payment (verificación autoritativa). Nunca redime: solo evalúa.';

REVOKE ALL ON FUNCTION public.evaluate_discount_code FROM PUBLIC;
-- Sin GRANT a anon/authenticated a propósito: se llama exclusivamente
-- desde otras funciones SECURITY DEFINER (mismo propietario), nunca
-- directamente desde el navegador.


-- ============================================================
-- 4. VALIDATE_DISCOUNT_CODE — preview pública para el botón "APLICAR"
-- ============================================================
-- Llamada por el Server Action que atiende el botón "APLICAR" del
-- checkout (ver lib/actions/discount_code_actions.ts). NUNCA reserva
-- stock ni crea ningún registro — es de solo lectura, así que puede
-- llamarse tantas veces como el comprador pulse "APLICAR" sin ningún
-- efecto secundario (requisito 8: "pulsar APLICAR no consume el cupón").
CREATE OR REPLACE FUNCTION public.validate_discount_code(p_code TEXT, p_email TEXT)
RETURNS TABLE (
  is_valid        BOOLEAN,
  reason          TEXT,
  code            TEXT,
  discount_type   TEXT,
  discount_value  NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT is_valid, reason, code, discount_type, discount_value
  FROM public.evaluate_discount_code(p_code, p_email);
$$;

COMMENT ON FUNCTION public.validate_discount_code IS 'Preview de solo lectura para el botón "APLICAR" del checkout — nunca redime ni reserva nada. La verificación autoritativa (la que de verdad decide cuánto se cobra) vuelve a correr dentro de prepare_wompi_payment al iniciar el pago.';

REVOKE ALL ON FUNCTION public.validate_discount_code FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_discount_code(TEXT, TEXT) TO anon, authenticated;

COMMIT;
