-- ============================================================
-- Migration: carrito server-side / híbrido — esquema (Fase 0)
-- ============================================================
-- Contexto:
--   Fase 0 de la migración del carrito de Madcarmo desde 100% client-side
--   (sessionStorage para invitados, localStorage para autenticados — ver
--   lib/cart/cart_storage.ts, lib/cart/cart_store.ts, lib/cart/cart_utils.ts,
--   types/cart.ts) hacia un carrito persistente server-side.
--
--   ESTA FASE NO ACTIVA EL CARRITO SERVER-SIDE. Solo crea la
--   infraestructura de base de datos. Después de aplicar esta migración:
--     * La aplicación NO lee ni escribe public.carts / public.cart_items.
--     * La fuente de verdad del carrito sigue siendo el navegador.
--     * El checkout, prepare_wompi_payment, las reservas de stock, el
--       webhook de Wompi, orders, la recuperación de carrito
--       (/carrito/recuperar/[token]), MailerLite, el newsletter, los
--       favoritos, Admin -> Clientes y el merge de carritos al iniciar
--       sesión se comportan EXACTAMENTE igual que antes.
--   Las tablas nacen vacías y así se quedan hasta la Fase 1.
--
-- Alcance de este archivo (todo aditivo — no toca ninguna tabla, función
-- ni trigger existente):
--   1. public.carts — cabecera del carrito. Identidad exclusiva:
--      profile_id (autenticado) XOR guest_token (visitante), nunca ambos,
--      nunca ninguno (CHECK carts_exactly_one_identity). Máquina de
--      estados por CHECK: active | converted | abandoned | merged.
--      Como máximo 1 carrito 'active' por identidad (índices únicos
--      parciales), pero historial ilimitado de carritos no-active.
--   2. public.cart_items — líneas del carrito. Identidad de línea idéntica
--      a la del carrito client-side actual (ver isSameLine en
--      lib/cart/cart_utils.ts): (product_type, product_id, variant_id,
--      size) dentro de un mismo cart_id. FK cart_id ON DELETE CASCADE.
--      quantity INTEGER > 0. NO guarda precio, descuento, envío gratis,
--      stock ni disponibilidad: esos valores se resuelven server-side con
--      la lógica existente, exactamente como hoy — el carrito solo guarda
--      referencias de producto + cantidad.
--   3. RLS en ambas tablas: mismo patrón que payment_attempts /
--      stock_reservations / checkout_recovery_tokens — RLS habilitada, SIN
--      policies de escritura para nadie, y una única policy de SELECT para
--      admin (is_admin()). Todo el acceso legítimo futuro pasará por
--      funciones SECURITY DEFINER / service_role (ver "Fase siguiente").
--
-- NO incluido a propósito en Fase 0 (ver "Fase siguiente" al final):
--   * RPCs de operación del carrito (cart_get / cart_add_item /
--     cart_set_quantity / cart_remove_item / cart_clear /
--     cart_merge_guest_into_account). Se difieren a la Fase 1: su lógica
--     real (merge de líneas, clamp de cantidad, validación del
--     guest_token, merge invitado -> cuenta) debe reflejar exactamente
--     cart_utils.ts, y crearlas ahora sería código muerto con riesgo de
--     divergir antes de que exista un consumidor. La única preparación que
--     RLS necesita de verdad es quedar en deny-all, que es lo que hace
--     esta migración.
--   * Cookie / middleware / cualquier código de navegador para el
--     guest_token. Solo se deja el esquema listo.
--   * Cron de expiración active -> abandoned y de borrado definitivo.
--     El esquema lo soporta (status, last_activity_at, expires_at, índice
--     carts_status_last_activity_idx) pero no se programa ningún job:
--     mientras las tablas estén vacías no habría nada que barrer, y la
--     definición de "abandonado" que hoy usa el negocio se basa en
--     payment_attempts, no en un carrito real (ver
--     lib/constants/abandoned_cart.ts / admin_list_customers).
--   * Cualquier cambio a cart_store.ts / cart_storage.ts / cart_utils.ts /
--     types/cart.ts / CartContext / /carrito / checkout /
--     prepare_wompi_payment / Wompi / orders / MailerLite / newsletter.
--
-- Convenciones seguidas (auditadas en el repo):
--   * BEGIN/COMMIT transaccional, mismo patrón que el resto de migraciones.
--   * gen_random_uuid() (pg_catalog, sin dependencia de la extensión
--     uuid-ossp ni de search_path — ver
--     20260903000000_fix_prepare_wompi_payment_uuid_search_path.sql) para
--     los DEFAULT de id, igual que stock_reservations_schema.
--   * TIMESTAMPTZ NOT NULL DEFAULT NOW() para created_at/updated_at.
--   * Trigger public.set_updated_at() reutilizado (creado en
--     20260727000001_categories_seo_lifecycle.sql).
--   * currency CHAR(3) DEFAULT 'COP', igual que payment_attempts.
--   * FK a public.profiles(id) ON DELETE CASCADE, igual que favorites /
--     addresses.
--   * RLS deny-all + SELECT admin, igual que payment_attempts /
--     stock_reservations.
--   * Índices únicos parciales para "como máximo uno", igual que
--     addresses_one_default_per_profile.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. PUBLIC.CARTS — cabecera del carrito
-- ============================================================
CREATE TABLE public.carts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identidad del dueño del carrito. EXACTAMENTE una de las dos:
  --   * profile_id  -> usuario autenticado (FK real a profiles, igual que
  --                    favorites / addresses; ON DELETE CASCADE: borrar la
  --                    cuenta borra sus carritos).
  --   * guest_token -> visitante sin sesión. Valor OPACO y ALEATORIO
  --                    (nunca un user id, nunca datos personales). En Fase
  --                    0 nadie lo genera ni lo lee: solo queda la columna.
  --                    La generación (256 bits aleatorios) y su transporte
  --                    (cookie httpOnly) son Fase 1.
  profile_id       UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  guest_token      TEXT,

  -- Máquina de estados del carrito. Sin otros valores sin justificación:
  --   active     -> carrito en uso (como máximo uno por identidad, ver
  --                 índices únicos parciales abajo).
  --   converted  -> se convirtió en un pedido (lo marcará finalize del
  --                 pago en una fase futura; en Fase 0 nada lo pone).
  --   abandoned  -> quedó inactivo más tiempo del permitido (lo marcará un
  --                 cron futuro; en Fase 0 no hay cron).
  --   merged     -> carrito de invitado fusionado dentro del de una cuenta
  --                 al iniciar sesión (Fase 1).
  status           TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'converted', 'abandoned', 'merged')),

  -- El proyecto opera en COP. El carrito NO es autoridad de precios: esta
  -- columna solo registra la moneda del carrito para trazabilidad. CHECK
  -- que la fija a 'COP' — mismo criterio que payment_attempts.currency.
  currency         CHAR(3) NOT NULL DEFAULT 'COP' CHECK (currency = 'COP'),

  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Última MODIFICACIÓN REAL del carrito (agregar/quitar/cambiar cantidad
  -- de una línea). Distinto de updated_at: updated_at lo bumpea el trigger
  -- set_carts_updated_at en CUALQUIER UPDATE de la fila (incluido un
  -- cambio de status hecho por un cron), mientras que last_activity_at solo
  -- lo actualizarán explícitamente las RPCs de mutación del carrito (Fase
  -- 1). Es la señal sobre la que un barrido futuro decidirá
  -- active -> abandoned.
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Momento a partir del cual el carrito debería dejar de considerarse
  -- vivo. NULL = sin expiración asignada todavía. En Fase 0 nada lo
  -- popula; queda listo para el cron de expiración de una fase futura.
  expires_at       TIMESTAMPTZ,

  -- Un carrito pertenece a un usuario autenticado O a un visitante, nunca
  -- a ambos y nunca a ninguno.
  CONSTRAINT carts_exactly_one_identity CHECK (
    (profile_id IS NOT NULL AND guest_token IS NULL)
    OR
    (profile_id IS NULL AND guest_token IS NOT NULL)
  )
);

COMMENT ON TABLE public.carts IS
  'Fase 0 (esquema, sin activar): cabecera de un carrito persistente server-side. Identidad exclusiva profile_id XOR guest_token (CHECK carts_exactly_one_identity). status: active | converted | abandoned | merged. Como máximo 1 active por identidad (índices carts_one_active_per_*), historial ilimitado de no-active. NO es autoridad de precios/stock: solo referencias de producto + cantidad en cart_items. En Fase 0 la aplicación NO lee ni escribe esta tabla — el carrito real sigue en sessionStorage/localStorage. Acceso: RLS deny-all + SELECT admin; el resto vía service_role / RPCs futuras.';
COMMENT ON COLUMN public.carts.profile_id IS 'Usuario autenticado dueño del carrito (FK profiles, ON DELETE CASCADE). NULL para carritos de visitante. Mutuamente excluyente con guest_token.';
COMMENT ON COLUMN public.carts.guest_token IS 'Token OPACO y ALEATORIO del visitante dueño del carrito — nunca un user id ni datos personales. NULL para carritos autenticados. En Fase 0 no se genera ni se lee: la cookie httpOnly y la generación (256 bits) son Fase 1.';
COMMENT ON COLUMN public.carts.status IS 'active (en uso, único por identidad) | converted (se volvió pedido) | abandoned (inactivo, lo marcará un cron futuro) | merged (invitado fusionado en una cuenta al hacer login). En Fase 0 todos los carritos que llegaran a crearse serían active; nada cambia el status todavía.';
COMMENT ON COLUMN public.carts.currency IS 'Siempre COP (CHECK). Trazabilidad, no cálculo: el precio real se resuelve server-side con la lógica existente, nunca desde el carrito.';
COMMENT ON COLUMN public.carts.last_activity_at IS 'Última modificación REAL del contenido del carrito (líneas). Lo actualizarán explícitamente las RPCs de mutación (Fase 1); NO lo toca el trigger de updated_at. Señal para el futuro barrido active -> abandoned.';
COMMENT ON COLUMN public.carts.expires_at IS 'Momento de expiración del carrito. NULL = sin asignar. En Fase 0 nada lo popula.';

-- ------------------------------------------------------------
-- Unicidad de carrito ACTIVO (no un UNIQUE simple: un mismo usuario o
-- token debe poder tener carritos históricos converted/abandoned/merged).
-- Índices únicos PARCIALES, mismo patrón que addresses_one_default_per_profile.
-- ------------------------------------------------------------
CREATE UNIQUE INDEX carts_one_active_per_profile
  ON public.carts (profile_id)
  WHERE profile_id IS NOT NULL AND status = 'active';

CREATE UNIQUE INDEX carts_one_active_per_guest_token
  ON public.carts (guest_token)
  WHERE guest_token IS NOT NULL AND status = 'active';

COMMENT ON INDEX public.carts_one_active_per_profile IS 'Como máximo 1 carrito status=active por profile_id. Los carritos no-active del mismo usuario no cuentan (historial permitido).';
COMMENT ON INDEX public.carts_one_active_per_guest_token IS 'Como máximo 1 carrito status=active por guest_token. Los carritos no-active del mismo token no cuentan.';

-- ------------------------------------------------------------
-- Índices de acceso. profile_id / guest_token para localizar TODOS los
-- carritos de una identidad (incluido el historial no-active, que los
-- índices únicos parciales de arriba no cubren). status + last_activity_at
-- para el futuro barrido de expiración (active más viejo que X).
-- ------------------------------------------------------------
CREATE INDEX carts_profile_id_idx        ON public.carts (profile_id)  WHERE profile_id IS NOT NULL;
CREATE INDEX carts_guest_token_idx       ON public.carts (guest_token) WHERE guest_token IS NOT NULL;
CREATE INDEX carts_status_last_activity_idx ON public.carts (status, last_activity_at);

-- Reutiliza public.set_updated_at() (20260727000001_categories_seo_lifecycle.sql).
CREATE TRIGGER set_carts_updated_at
BEFORE UPDATE ON public.carts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;

-- Única policy: SELECT para admin (panel "carrito actual visible desde el
-- Admin"). SIN policies de INSERT/UPDATE/DELETE para nadie, y SIN SELECT
-- para anon/authenticated: RLS habilitada + cero policies permisivas =
-- nadie accede vía PostgREST con session key. service_role sigue
-- accediendo (Supabase lo exceptúa de RLS por diseño). El acceso legítimo
-- de invitados y usuarios pasará exclusivamente por funciones SECURITY
-- DEFINER (Fase 1). Mismo patrón exacto que payment_attempts /
-- stock_reservations / checkout_recovery_tokens.
CREATE POLICY "admin can view carts"
  ON public.carts FOR SELECT
  USING (public.is_admin());


-- ============================================================
-- 2. PUBLIC.CART_ITEMS — líneas del carrito
-- ============================================================
CREATE TABLE public.cart_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Borrar un carrito borra sus líneas.
  cart_id       UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,

  -- Tipos vigentes de Madcarmo (ver types/cart.ts y
  -- order_items_product_type_check). Extender es un ALTER de este CHECK,
  -- mismo mecanismo ya usado para sumar 'cap'/'combo' en otras tablas.
  product_type  TEXT NOT NULL CHECK (product_type IN ('tshirt', 'cap', 'combo')),

  -- Referencia BLANDA (sin FK): product_id apunta a tshirt / cap / combo
  -- según product_type — no hay una sola tabla destino, así que no se
  -- puede poner una FK real. Mismo criterio que order_items.product_id,
  -- inventory_movements.variant_id y mailerlite_ecommerce_products.
  -- La validación de que el producto existe se hará en las RPCs de Fase 1.
  product_id    UUID NOT NULL,

  -- variant_id / size: parte de la identidad de línea. NULLABLE en el
  -- esquema por flexibilidad futura, aunque el carrito client-side actual
  -- SIEMPRE los provee no-nulos (types/cart.ts: variantId: string,
  -- size: Size | CapSize). Para 'combo' el cliente pasa variant_id =
  -- combo.id (un combo no tiene tabla de variantes) y por eso `size`
  -- también entra en la identidad — ver isSameLine en cart_utils.ts. Sin
  -- FK en variant_id por el mismo motivo polimórfico que product_id.
  variant_id    UUID,
  size          TEXT,

  -- Cantidad de unidades de la línea. Nunca <= 0 (una línea en 0 se
  -- elimina, no se guarda — mismo comportamiento que updateItemQuantity en
  -- cart_utils.ts). NO se guarda stock disponible, ni precio, ni
  -- originalPrice, ni descuento, ni freeShipping, ni lowStock: todo eso lo
  -- resuelve la lógica server-side existente al momento de checkout, y
  -- prepare_wompi_payment sigue siendo la autoridad final del importe.
  quantity      INTEGER NOT NULL CHECK (quantity > 0),

  added_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cart_items IS
  'Fase 0 (esquema, sin activar): líneas de un public.carts. Identidad de línea IDÉNTICA a la del carrito client-side actual (isSameLine en lib/cart/cart_utils.ts): (product_type, product_id, variant_id, size) dentro de un cart_id — impuesta por el índice único cart_items_unique_line. Guarda SOLO referencias + cantidad; nunca precio, descuento, envío gratis, stock ni disponibilidad (se resuelven server-side con la lógica existente). En Fase 0 la aplicación NO escribe aquí.';
COMMENT ON COLUMN public.cart_items.cart_id IS 'Carrito al que pertenece la línea. ON DELETE CASCADE: borrar el carrito borra sus líneas.';
COMMENT ON COLUMN public.cart_items.product_id IS 'Referencia blanda (sin FK) a tshirt/cap/combo según product_type — polimórfica, igual que order_items.product_id. Se valida en las RPCs de Fase 1.';
COMMENT ON COLUMN public.cart_items.variant_id IS 'Variante de la línea. Para tshirt/cap: la variante real. Para combo: el propio combo.id (no hay tabla de variantes de combo), por lo que `size` también desambigua la línea. Sin FK (polimórfico). NULLABLE en el esquema; el cliente actual siempre lo envía.';
COMMENT ON COLUMN public.cart_items.size IS 'Talla de la línea. Parte de la identidad de línea (imprescindible para combos, no-op para tshirt/cap cuyo variant_id ya fija la talla). NULLABLE en el esquema; el cliente actual siempre la envía.';
COMMENT ON COLUMN public.cart_items.quantity IS 'Unidades de la línea, siempre > 0. NO se guarda stock/precio/descuento aquí: el carrito no es autoridad de esos valores.';

-- ------------------------------------------------------------
-- Identidad de línea única dentro de un carrito. Debe replicar EXACTAMENTE
-- isSameLine() de cart_utils.ts: dos líneas son "la misma" si coinciden en
-- (product_type, product_id, variant_id, size).
--
-- COALESCE sobre variant_id y size para tratar NULL como un valor más (en
-- un UNIQUE normal dos NULL NO colisionan, así que sin esto podrían
-- insertarse dos líneas "iguales" ambas con size NULL). Sentinela para
-- variant_id: el UUID nil, que gen_random_uuid() nunca produce (todos los
-- variant_id reales — incluido combo.id — vienen de gen_random_uuid()).
-- Sentinela para size: cadena vacía, que no es una talla válida.
-- Alternativa NULLS NOT DISTINCT (PG15+) descartada a favor de esto por
-- ser explícito e independiente de la versión de Postgres.
-- ------------------------------------------------------------
CREATE UNIQUE INDEX cart_items_unique_line
  ON public.cart_items (
    cart_id,
    product_type,
    product_id,
    COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(size, '')
  );

COMMENT ON INDEX public.cart_items_unique_line IS 'Impide duplicar la misma línea (product_type, product_id, variant_id, size) dentro de un cart_id — misma semántica que isSameLine() en lib/cart/cart_utils.ts. COALESCE para que NULL cuente como valor (dos líneas con size NULL colisionan). El prefijo cart_id sirve también las consultas "líneas de este carrito" y el ON DELETE CASCADE, por eso no se crea un índice suelto de cart_id (evitar sobreindexar).';

-- Reutiliza public.set_updated_at().
CREATE TRIGGER set_cart_items_updated_at
BEFORE UPDATE ON public.cart_items
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

-- Igual que public.carts: SELECT admin, sin escritura para nadie vía
-- PostgREST. service_role y RPCs SECURITY DEFINER (Fase 1) para el resto.
CREATE POLICY "admin can view cart_items"
  ON public.cart_items FOR SELECT
  USING (public.is_admin());

COMMIT;
