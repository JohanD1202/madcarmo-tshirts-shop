-- ============================================================
-- Migration: carrito server-side / híbrido — RPCs de operación (Fase 1)
-- ============================================================
-- Contexto:
--   Fase 1 de la migración del carrito. La aplicación sigue usando
--   sessionStorage (invitado) / localStorage (autenticado) como FUENTE DE
--   VERDAD — ver lib/cart/cart_store.ts. Esta fase añade una capa de
--   "doble escritura best-effort" al servidor: cada mutación local se
--   replica de forma asíncrona y tolerante a fallos vía las RPCs de abajo.
--   El servidor es SOLO un espejo en esta fase (no autoridad de precio,
--   stock, ni del contenido del carrito). Ver docs/cart-server-migration.md.
--
--   Fase 0 (20260926000000_cart_server_phase0_schema.sql) creó public.carts
--   y public.cart_items con RLS deny-all + SELECT admin. Esta migración NO
--   añade ninguna policy de escritura para anon/authenticated: todo el
--   acceso de escritura pasa por estas funciones SECURITY DEFINER, que solo
--   puede ejecutar `service_role` (el servidor de Next.js, nunca el
--   navegador — la service_role key jamás llega al bundle, ver
--   lib/supabase/admin.ts).
--
-- Modelo de identidad y por qué la identidad es un PARÁMETRO:
--   El servidor de Next.js llama estas RPCs con el cliente `service_role`
--   (createAdminClient), que NO lleva contexto de usuario — auth.uid() es
--   NULL dentro de la función. Por eso la identidad se pasa explícitamente:
--     * p_profile_id       -> resuelto server-side desde auth.getUser()
--                             (la sesión real), NUNCA desde el navegador.
--     * p_guest_token_hash -> sha256 del token opaco de 256 bits que vive
--                             SOLO en la cookie HttpOnly `mdc_gc` (el
--                             navegador no puede leerlo con document.cookie
--                             ni pasarlo). El servidor lee la cookie y
--                             hashea; la tabla nunca ve el token en claro.
--   Como estas RPCs solo las puede ejecutar `service_role` y la identidad
--   la deriva el servidor (sesión + cookie HttpOnly), un atacante no tiene
--   camino para inyectar un profile_id ni un guest token ajenos. Mismo
--   patrón de "identidad como parámetro validado server-side" que ya usan
--   admin_set_user_role(p_actor_id, ...) y
--   list_abandoned_cart_attempts_for_mailerlite.
--
-- Semántica replicada (leer antes de tocar): las RPCs reproducen
-- EXACTAMENTE lib/cart/cart_utils.ts —
--   * clampQuantity(q, stock) = min(max(trunc(q), 0), stock)
--   * addOrMergeItem: línea nueva se inserta; línea existente SUMA cantidad
--     (con el mismo clamp); una línea que ya existía conserva su posición
--     (no se toca added_at en un re-add).
--   * updateItemQuantity: quantity > 0 actualiza; quantity <= 0 elimina.
--   * mergeCartsOnLogin: fusiona línea por línea, sumando cantidades.
--   Identidad de línea = (product_type, product_id, variant_id, size)
--   dentro de un cart_id (índice cart_items_unique_line de Fase 0).
--
-- Alcance de este archivo:
--   1. Renombra carts.guest_token -> carts.guest_token_hash (+ sus dos
--      índices), para dejar explícito que se almacena el SHA-256, nunca el
--      token en claro (decisión pendiente de Fase 0, ver
--      docs/cart-server-migration.md). Es un RENAME (no DROP): no destruye
--      datos, y las tablas están vacías porque la app todavía no las usa.
--   2. cart_resolve_active_id() — helper interno (sin GRANT): localiza o
--      crea el carrito 'active' de una identidad, con lock.
--   3. cart_get / cart_add_item / cart_set_quantity / cart_remove_item /
--      cart_clear / cart_merge_guest_into_account — EXECUTE solo service_role.
--
-- NO incluido (fases posteriores, ver docs/cart-server-migration.md):
--   converted / abandoned / expiración / hard delete / cron / Admin
--   "Carrito actual" / mover la reserva de stock al carrito / migrar
--   prepare_wompi_payment a p_cart_id / servidor como fuente de verdad.
--   prepare_wompi_payment, Wompi, orders, MailerLite, newsletter,
--   favoritos y Admin Customers NO se tocan.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. carts.guest_token -> carts.guest_token_hash
-- ============================================================
-- RENAME propaga automáticamente el nuevo nombre a la expresión del CHECK
-- carts_exactly_one_identity y a los predicados de los índices parciales
-- (Postgres reescribe las dependencias). Se renombran también los índices
-- para que su nombre siga describiendo la columna.
ALTER TABLE public.carts RENAME COLUMN guest_token TO guest_token_hash;

ALTER INDEX public.carts_one_active_per_guest_token RENAME TO carts_one_active_per_guest_token_hash;
ALTER INDEX public.carts_guest_token_idx            RENAME TO carts_guest_token_hash_idx;

COMMENT ON COLUMN public.carts.guest_token_hash IS
  'SHA-256 (hex) del token opaco de 256 bits del visitante. El token en claro vive SOLO en la cookie HttpOnly `mdc_gc` — nunca se almacena ni se registra. NULL para carritos autenticados. Mutuamente excluyente con profile_id (CHECK carts_exactly_one_identity). Como máximo 1 carrito active por hash (índice carts_one_active_per_guest_token_hash).';

COMMENT ON INDEX public.carts_one_active_per_guest_token_hash IS 'Como máximo 1 carrito status=active por guest_token_hash. Los carritos no-active del mismo hash (p.ej. merged tras un login) no cuentan.';

-- ============================================================
-- 2. cart_resolve_active_id — helper interno (NO se otorga a nadie)
-- ============================================================
-- Localiza el carrito 'active' de la identidad dada y lo bloquea
-- (FOR UPDATE) para serializar mutaciones concurrentes sobre el mismo
-- carrito. Si no existe y p_create = TRUE, lo crea; una carrera en la
-- creación (dos "primeras mutaciones" simultáneas de la misma identidad)
-- se resuelve capturando unique_violation y releyendo con lock. Si no
-- existe y p_create = FALSE, devuelve NULL (nunca crea un carrito vacío —
-- ver sección 11 de la especificación).
CREATE OR REPLACE FUNCTION public.cart_resolve_active_id(
  p_profile_id       UUID,
  p_guest_token_hash TEXT,
  p_create           BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
BEGIN
  IF num_nonnulls(p_profile_id, p_guest_token_hash) <> 1 THEN
    RAISE EXCEPTION 'cart_resolve_active_id: se requiere exactamente una identidad (profile_id XOR guest_token_hash)';
  END IF;

  SELECT id INTO v_cart_id
  FROM public.carts
  WHERE status = 'active'
    AND ((p_profile_id IS NOT NULL AND profile_id = p_profile_id)
      OR (p_guest_token_hash IS NOT NULL AND guest_token_hash = p_guest_token_hash))
  FOR UPDATE;

  IF FOUND THEN
    RETURN v_cart_id;
  END IF;

  IF NOT p_create THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO public.carts (profile_id, guest_token_hash)
    VALUES (p_profile_id, p_guest_token_hash)
    RETURNING id INTO v_cart_id;
  EXCEPTION WHEN unique_violation THEN
    -- Otra transacción creó el carrito active de esta identidad entre el
    -- SELECT y el INSERT: releer con lock y usar ese.
    SELECT id INTO v_cart_id
    FROM public.carts
    WHERE status = 'active'
      AND ((p_profile_id IS NOT NULL AND profile_id = p_profile_id)
        OR (p_guest_token_hash IS NOT NULL AND guest_token_hash = p_guest_token_hash))
    FOR UPDATE;
  END;

  RETURN v_cart_id;
END;
$$;

COMMENT ON FUNCTION public.cart_resolve_active_id(UUID, TEXT, BOOLEAN) IS 'Helper interno de las RPCs de carrito: localiza (con FOR UPDATE) el carrito active de una identidad; lo crea si p_create y no existe, tolerando carreras de creación. Sin GRANT: solo lo invocan las otras funciones SECURITY DEFINER de carrito.';

REVOKE ALL ON FUNCTION public.cart_resolve_active_id(UUID, TEXT, BOOLEAN) FROM PUBLIC;

-- ============================================================
-- 3. cart_get — leer el carrito de la identidad actual
-- ============================================================
-- NO crea carrito, NO bloquea filas. Devuelve solo lo necesario para
-- reconstruir el carrito local; NUNCA precio/descuento/stock/freeShipping
-- (el servidor no es autoridad de esos valores en Fase 1). Orden: línea
-- más reciente primero (added_at DESC), para reflejar addOrMergeItem, que
-- antepone las líneas nuevas.
CREATE OR REPLACE FUNCTION public.cart_get(
  p_profile_id       UUID,
  p_guest_token_hash TEXT
)
RETURNS TABLE (
  cart_id      UUID,
  status       TEXT,
  currency     TEXT,
  item_id      UUID,
  product_type TEXT,
  product_id   UUID,
  variant_id   UUID,
  size         TEXT,
  quantity     INT,
  added_at     TIMESTAMPTZ,
  updated_at   TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
BEGIN
  IF num_nonnulls(p_profile_id, p_guest_token_hash) <> 1 THEN
    RAISE EXCEPTION 'cart_get: se requiere exactamente una identidad (profile_id XOR guest_token_hash)';
  END IF;

  SELECT c.id INTO v_cart_id
  FROM public.carts c
  WHERE c.status = 'active'
    AND ((p_profile_id IS NOT NULL AND c.profile_id = p_profile_id)
      OR (p_guest_token_hash IS NOT NULL AND c.guest_token_hash = p_guest_token_hash));

  IF v_cart_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    c.id, c.status, c.currency::TEXT,
    ci.id, ci.product_type, ci.product_id, ci.variant_id, ci.size, ci.quantity,
    ci.added_at, ci.updated_at
  FROM public.carts c
  LEFT JOIN public.cart_items ci ON ci.cart_id = c.id
  WHERE c.id = v_cart_id
  ORDER BY ci.added_at DESC NULLS LAST, ci.id DESC;
END;
$$;

COMMENT ON FUNCTION public.cart_get(UUID, TEXT) IS 'Devuelve el carrito active de la identidad (una fila por línea; una fila con item_id NULL si el carrito existe pero está vacío; 0 filas si no hay carrito). No crea nada. NO expone precio/stock: el servidor no es autoridad de esos valores en Fase 1. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_get(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_get(UUID, TEXT) TO service_role;

-- ============================================================
-- 4. cart_add_item — addOrMergeItem() + clampQuantity()
-- ============================================================
-- Réplica de lib/cart/cart_utils.ts::addOrMergeItem:
--   * línea inexistente -> INSERT con quantity = clamp(p_quantity, p_max_quantity)
--   * línea existente    -> quantity = clamp(quantity + p_quantity, p_max_quantity)
-- Atómico frente a concurrencia: cart_resolve_active_id ya bloqueó la fila
-- de public.carts (FOR UPDATE), así que dos cart_add_item de la MISMA
-- identidad se serializan en ese lock — el segundo espera al primero y
-- entonces ve la línea ya insertada, la actualiza y suma (nunca se pierde
-- cantidad). Por eso basta UPDATE-luego-INSERT, sin ON CONFLICT.
-- p_max_quantity es el tope de disponibilidad que YA calculó el cliente
-- (item.stock en CartItem). El servidor NO resuelve stock por su cuenta en
-- Fase 1 (ver sección 6/11); NULL = sin tope.
-- Valida coherencia del producto contra las tablas reales (sección 12), sin
-- duplicar lógica de precios.
CREATE OR REPLACE FUNCTION public.cart_add_item(
  p_profile_id       UUID,
  p_guest_token_hash TEXT,
  p_product_type     TEXT,
  p_product_id       UUID,
  p_variant_id       UUID,
  p_size             TEXT,
  p_quantity         INT,
  p_max_quantity     INT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
  v_qty     INT;
  v_valid   BOOLEAN;
  v_rows    INT;
BEGIN
  IF p_product_type NOT IN ('tshirt', 'cap', 'combo') THEN
    RAISE EXCEPTION 'cart_add_item: product_type inválido (%)', p_product_type;
  END IF;

  -- Coherencia producto+variante (sección 12). product_id es referencia
  -- blanda: se valida contra la tabla que corresponde al product_type.
  --
  -- Para tshirt/cap NO se valida `size` contra la variante a propósito: la
  -- fila de variante ya determina la talla, y el cliente SIEMPRE envía
  -- variant_id y size derivados de la MISMA variante seleccionada (ver
  -- types/cart.ts / cart_store.ts) — estructuralmente no puede mandar un par
  -- incoherente. El único llamador es service_role (el servidor de Next),
  -- que reenvía ese CartItem tal cual. Una línea incoherente, además, no
  -- tiene efecto aguas abajo en Fase 1 (sin FK, cart_get no cableado a la
  -- UI). Fase 2 (input más laxo / hidratación desde el servidor) debería
  -- agregar la validación de talla.
  -- Para combo SÍ se valida la talla porque no hay tabla de variantes:
  -- variant_id = combo.id y la talla debe estar habilitada en combo_sizes.
  IF p_product_type = 'tshirt' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tshirt_variants
      WHERE id = p_variant_id AND tshirt_id = p_product_id
    ) INTO v_valid;
  ELSIF p_product_type = 'cap' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.cap_variants
      WHERE id = p_variant_id AND cap_id = p_product_id
    ) INTO v_valid;
  ELSE
    -- combo: no hay tabla de variantes; el cliente usa variant_id = combo.id
    -- (ver types/cart.ts). La talla, si viene, debe estar habilitada.
    SELECT (p_variant_id = p_product_id)
       AND EXISTS (SELECT 1 FROM public.combo WHERE id = p_product_id)
       AND (p_size IS NULL OR EXISTS (
             SELECT 1 FROM public.combo_sizes WHERE combo_id = p_product_id AND size = p_size))
      INTO v_valid;
  END IF;

  IF NOT v_valid THEN
    RAISE EXCEPTION 'cart_add_item: combinación producto/variante/talla incoherente (% % % %)',
      p_product_type, p_product_id, p_variant_id, p_size;
  END IF;

  -- clampQuantity(p_quantity, p_max_quantity)
  v_qty := GREATEST(COALESCE(p_quantity, 0), 0);
  IF p_max_quantity IS NOT NULL THEN
    v_qty := LEAST(v_qty, GREATEST(p_max_quantity, 0));
  END IF;

  -- clamp a 0 => nada que persistir (cart_items tiene CHECK quantity > 0).
  -- Divergencia acotada y documentada frente al carrito local, que sí
  -- guardaría una línea en 0 en este caso degenerado (agregar algo sin
  -- stock). No se crea carrito si no hay nada que insertar.
  IF v_qty <= 0 THEN
    RETURN NULL;
  END IF;

  v_cart_id := public.cart_resolve_active_id(p_profile_id, p_guest_token_hash, TRUE);

  -- Línea existente -> suma (con clamp). El lock de la fila carts que tomó
  -- cart_resolve_active_id serializa esto frente a otro cart_add_item de la
  -- misma identidad.
  UPDATE public.cart_items
  SET quantity = CASE
        WHEN p_max_quantity IS NULL THEN quantity + v_qty
        ELSE LEAST(quantity + v_qty, GREATEST(p_max_quantity, 0))
      END,
      updated_at = now()
  WHERE cart_id = v_cart_id
    AND product_type = p_product_type
    AND product_id = p_product_id
    AND variant_id IS NOT DISTINCT FROM p_variant_id
    AND size IS NOT DISTINCT FROM p_size;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
    VALUES (v_cart_id, p_product_type, p_product_id, p_variant_id, p_size, v_qty);
  END IF;

  UPDATE public.carts SET last_activity_at = now() WHERE id = v_cart_id;

  RETURN v_cart_id;
END;
$$;

COMMENT ON FUNCTION public.cart_add_item(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) IS 'Réplica de addOrMergeItem()+clampQuantity() de lib/cart/cart_utils.ts. Crea el carrito active en la primera mutación. UPDATE-luego-INSERT serializado por el lock de la fila carts (cart_resolve_active_id) -> suma de cantidades sin perder concurrentes. Valida coherencia producto/variante/talla; NO resuelve precio ni stock (p_max_quantity lo aporta el cliente). SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_add_item(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_add_item(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) TO service_role;

-- ============================================================
-- 5. cart_set_quantity — updateItemQuantity()
-- ============================================================
--   clamp(p_quantity, p_max_quantity) > 0  -> UPDATE la línea
--   <= 0                                   -> DELETE la línea (nunca se
--                                            guarda quantity 0)
-- No crea carrito. Si no hay carrito active o la línea no existe: no-op.
CREATE OR REPLACE FUNCTION public.cart_set_quantity(
  p_profile_id       UUID,
  p_guest_token_hash TEXT,
  p_product_type     TEXT,
  p_product_id       UUID,
  p_variant_id       UUID,
  p_size             TEXT,
  p_quantity         INT,
  p_max_quantity     INT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
  v_qty     INT;
  v_rows    INT;
BEGIN
  v_cart_id := public.cart_resolve_active_id(p_profile_id, p_guest_token_hash, FALSE);
  IF v_cart_id IS NULL THEN
    RETURN FALSE;
  END IF;

  v_qty := GREATEST(COALESCE(p_quantity, 0), 0);
  IF p_max_quantity IS NOT NULL THEN
    v_qty := LEAST(v_qty, GREATEST(p_max_quantity, 0));
  END IF;

  IF v_qty <= 0 THEN
    DELETE FROM public.cart_items
    WHERE cart_id = v_cart_id
      AND product_type = p_product_type
      AND product_id = p_product_id
      AND variant_id IS NOT DISTINCT FROM p_variant_id
      AND size IS NOT DISTINCT FROM p_size;
  ELSE
    UPDATE public.cart_items
    SET quantity = v_qty, updated_at = now()
    WHERE cart_id = v_cart_id
      AND product_type = p_product_type
      AND product_id = p_product_id
      AND variant_id IS NOT DISTINCT FROM p_variant_id
      AND size IS NOT DISTINCT FROM p_size;
  END IF;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE public.carts SET last_activity_at = now() WHERE id = v_cart_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

COMMENT ON FUNCTION public.cart_set_quantity(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) IS 'Réplica de updateItemQuantity(): clamp>0 actualiza la línea, clamp<=0 la elimina (nunca guarda 0). Identifica la línea por (product_type, product_id, variant_id, size) dentro del carrito active de la identidad (IS NOT DISTINCT FROM para NULLs). No crea carrito. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_set_quantity(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_set_quantity(UUID, TEXT, TEXT, UUID, UUID, TEXT, INT, INT) TO service_role;

-- ============================================================
-- 6. cart_remove_item — removeCartItem()
-- ============================================================
CREATE OR REPLACE FUNCTION public.cart_remove_item(
  p_profile_id       UUID,
  p_guest_token_hash TEXT,
  p_product_type     TEXT,
  p_product_id       UUID,
  p_variant_id       UUID,
  p_size             TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
  v_rows    INT;
BEGIN
  v_cart_id := public.cart_resolve_active_id(p_profile_id, p_guest_token_hash, FALSE);
  IF v_cart_id IS NULL THEN
    RETURN FALSE;
  END IF;

  DELETE FROM public.cart_items
  WHERE cart_id = v_cart_id
    AND product_type = p_product_type
    AND product_id = p_product_id
    AND variant_id IS NOT DISTINCT FROM p_variant_id
    AND size IS NOT DISTINCT FROM p_size;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE public.carts SET last_activity_at = now() WHERE id = v_cart_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

COMMENT ON FUNCTION public.cart_remove_item(UUID, TEXT, TEXT, UUID, UUID, TEXT) IS 'Réplica de removeCartItem(): elimina la línea (product_type, product_id, variant_id, size) del carrito active de la identidad. Nunca toca líneas de otro carrito. No crea carrito. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_remove_item(UUID, TEXT, TEXT, UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_remove_item(UUID, TEXT, TEXT, UUID, UUID, TEXT) TO service_role;

-- ============================================================
-- 7. cart_clear — vacía las líneas, conserva la fila carts
-- ============================================================
-- La fila public.carts sobrevive como status = 'active' (Fase 1 no
-- implementa converted/abandoned/hard delete). last_activity_at solo se
-- bumpea si realmente se borró algo.
CREATE OR REPLACE FUNCTION public.cart_clear(
  p_profile_id       UUID,
  p_guest_token_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
  v_rows    INT;
BEGIN
  v_cart_id := public.cart_resolve_active_id(p_profile_id, p_guest_token_hash, FALSE);
  IF v_cart_id IS NULL THEN
    RETURN FALSE;
  END IF;

  DELETE FROM public.cart_items WHERE cart_id = v_cart_id;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE public.carts SET last_activity_at = now() WHERE id = v_cart_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

COMMENT ON FUNCTION public.cart_clear(UUID, TEXT) IS 'Elimina todas las líneas del carrito active de la identidad; conserva la fila carts como active (Fase 1 no implementa converted/abandoned/hard delete). No crea carrito. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_clear(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_clear(UUID, TEXT) TO service_role;

-- ============================================================
-- 8. cart_merge_guest_into_account — mergeCartsOnLogin()
-- ============================================================
-- Fusiona el carrito de invitado dentro del de la cuenta al iniciar sesión.
-- Atómico e idempotente. Bloquea (FOR UPDATE) TODOS los carritos active de
-- ambas identidades antes de decidir nada, así dos logins casi simultáneos
-- se serializan y el segundo encuentra el carrito de invitado ya 'merged'
-- -> 'noop', sin doble fusión.
--
-- Caso A (no hay carrito active de la cuenta): se reasigna el carrito de
--   invitado tal cual (profile_id = usuario, guest_token_hash = NULL). Si
--   una carrera creó un carrito de cuenta en el intertanto, el UPDATE choca
--   con carts_one_active_per_profile -> se captura y se cae al Caso B.
-- Caso B (ambos existen): se fusiona línea por línea sumando cantidades
--   (mergeCartsOnLogin -> addOrMergeItem). El carrito de invitado pasa a
--   status = 'merged' y no se reutiliza.
--
-- Nota de divergencia (documentada): la fusión suma cantidades SIN reaplicar
-- el clamp de stock, porque cart_items no persiste el stock por línea. El
-- carrito local del navegador ya aplicó mergeCartsOnLogin con su clamp y
-- sigue siendo la fuente de verdad en Fase 1; la próxima mutación real
-- resincroniza cantidades. Aceptable para un espejo best-effort.
CREATE OR REPLACE FUNCTION public.cart_merge_guest_into_account(
  p_profile_id       UUID,
  p_guest_token_hash TEXT
)
RETURNS TABLE (status TEXT, merged_lines INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guest_id UUID;
  v_acct_id  UUID;
  v_lines    INT := 0;
  v_gi       RECORD;
  v_rows     INT;
BEGIN
  IF p_profile_id IS NULL OR p_guest_token_hash IS NULL THEN
    RAISE EXCEPTION 'cart_merge_guest_into_account: se requieren profile_id y guest_token_hash';
  END IF;

  PERFORM 1 FROM public.carts
  WHERE status = 'active'
    AND (profile_id = p_profile_id OR guest_token_hash = p_guest_token_hash)
  FOR UPDATE;

  SELECT id INTO v_guest_id
  FROM public.carts
  WHERE status = 'active' AND guest_token_hash = p_guest_token_hash;

  IF v_guest_id IS NULL THEN
    RETURN QUERY SELECT 'noop'::TEXT, 0;
    RETURN;
  END IF;

  SELECT id INTO v_acct_id
  FROM public.carts
  WHERE status = 'active' AND profile_id = p_profile_id;

  IF v_acct_id IS NULL THEN
    BEGIN
      UPDATE public.carts
      SET profile_id = p_profile_id, guest_token_hash = NULL, last_activity_at = now()
      WHERE id = v_guest_id;

      RETURN QUERY
        SELECT 'reassigned'::TEXT, (SELECT count(*)::INT FROM public.cart_items WHERE cart_id = v_guest_id);
      RETURN;
    EXCEPTION WHEN unique_violation THEN
      -- Carrera: apareció un carrito active de la cuenta. Releer con lock y
      -- fusionar (Caso B).
      SELECT id INTO v_acct_id
      FROM public.carts
      WHERE status = 'active' AND profile_id = p_profile_id
      FOR UPDATE;
    END;
  END IF;

  IF v_acct_id IS NULL THEN
    RAISE EXCEPTION 'cart_merge_guest_into_account: estado inesperado (sin carrito de cuenta tras la carrera)';
  END IF;

  -- Fusión línea por línea (mergeCartsOnLogin -> addOrMergeItem). El carrito
  -- de la cuenta está bloqueado (FOR UPDATE arriba), así que UPDATE-luego-
  -- INSERT por línea es seguro sin ON CONFLICT.
  FOR v_gi IN
    SELECT product_type, product_id, variant_id, size, quantity
    FROM public.cart_items
    WHERE cart_id = v_guest_id
  LOOP
    UPDATE public.cart_items
    SET quantity = quantity + v_gi.quantity, updated_at = now()
    WHERE cart_id = v_acct_id
      AND product_type = v_gi.product_type
      AND product_id = v_gi.product_id
      AND variant_id IS NOT DISTINCT FROM v_gi.variant_id
      AND size IS NOT DISTINCT FROM v_gi.size;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
      VALUES (v_acct_id, v_gi.product_type, v_gi.product_id, v_gi.variant_id, v_gi.size, v_gi.quantity);
    END IF;

    v_lines := v_lines + 1;
  END LOOP;

  UPDATE public.carts SET status = 'merged'         WHERE id = v_guest_id;
  UPDATE public.carts SET last_activity_at = now()  WHERE id = v_acct_id;

  RETURN QUERY SELECT 'merged'::TEXT, v_lines;
END;
$$;

COMMENT ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) IS 'Réplica de mergeCartsOnLogin(): fusiona el carrito de invitado en el de la cuenta al iniciar sesión. Atómico (FOR UPDATE sobre todos los carritos active de ambas identidades) e idempotente (segunda llamada -> noop; el carrito de invitado queda status=merged). Caso A: reasigna el carrito de invitado si la cuenta no tiene uno. Caso B: fusiona línea por línea sumando cantidades. status: noop | reassigned | merged. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) TO service_role;

COMMIT;
