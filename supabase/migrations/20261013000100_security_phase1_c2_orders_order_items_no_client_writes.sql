-- ============================================================
-- SEGURIDAD — FASE 1 · C2 (CRITICAL)
-- Elimina la capacidad del cliente de INSERTAR orders / order_items
-- ============================================================
-- Hallazgo (auditoría): siguen activas las políticas RLS heredadas del
-- checkout pre-Wompi (creadas en 20260726150000_checkout_database_refactor.sql):
--     "customer creates orders"          ON public.orders      FOR INSERT WITH CHECK (profile_id = auth.uid())
--     "customer inserts own order items" ON public.order_items FOR INSERT WITH CHECK (order_id IN (SELECT id FROM public.orders WHERE profile_id = auth.uid()))
-- Ninguna migración posterior las eliminó. Permiten que un usuario
-- AUTENTICADO haga `POST /rest/v1/orders` / `/order_items` directamente y
-- fabrique pedidos `confirmed` con `total`, `paid_at` y `customer_email`
-- arbitrarios (el `WITH CHECK` solo valida `profile_id = auth.uid()`, no
-- restringe columnas). El flujo legítimo de Wompi NO necesita que el cliente
-- inserte nada: `finalize_wompi_payment_attempt` (SECURITY DEFINER, EXECUTE
-- solo `service_role`) crea orders/order_items/payment y NO pasa por RLS.
--
-- Verificado en el repo ANTES de esta migración:
--   * Ningún código de la app hace `.from('orders').insert(...)` ni
--     `.from('order_items').insert(...)` — todas las referencias son
--     `.select()` (lecturas propias del cliente / admin) o `.update()`
--     (solo Admin -> Pedidos, vía sesión de admin, ver orders_service.ts).
--   * `finalize_wompi_payment_attempt` inserta con `service_role` (ignora RLS).
--   * `order_status_history` YA tiene "admin manages all" + "customer sees
--     own" (no se toca).
--   * Las políticas de LECTURA de cliente ("customer sees own orders" /
--     "customer sees own order items") se CONSERVAN intactas.
--
-- SOBRE LA INCÓGNITA DEL ESQUEMA BASE: `orders`/`order_items` se crearon
-- antes de que empezara el versionado de migraciones; sus migraciones solo
-- añaden las 2 políticas de cliente (SELECT + INSERT) y NO crean una
-- política "admin ... FOR ALL". Que Admin -> Pedidos funcione hoy implica
-- que O BIEN RLS está deshabilitado en estas tablas (peor caso: cualquier
-- authenticated escribe cualquier fila), O BIEN existe una política de admin
-- en el esquema base. Esta migración es SEGURA en AMBOS casos:
--   1. DROP de las 2 políticas de INSERT de cliente (por nombre exacto).
--   2. ENABLE ROW LEVEL SECURITY (idempotente — no-op si ya estaba on;
--      cierra el peor caso si estaba off).
--   3. CREATE de una política explícita "admin manages all ..." FOR ALL
--      USING/ WITH CHECK (public.is_admin()) — garantiza que Admin siga
--      leyendo/actualizando pedidos aunque RLS pase a estar on y no hubiera
--      política de admin. Si ya existía una equivalente, ambas son
--      permisivas y se combinan con OR: efecto idéntico, sin regresión.
--   4. Se CONSERVAN las políticas de SELECT de cliente.
-- Resultado: todos los caminos legítimos verificados en el código siguen
-- funcionando (admin por is_admin(); cliente lee lo suyo; servidor por
-- service_role) y NINGÚN rol anon/authenticated puede volver a INSERTAR
-- orders/order_items.
--
-- NO toca: prepare_wompi_payment, finalize_wompi_payment_attempt, el
-- webhook, el flujo de pago, las reservas de stock, PQRSF, ni la estructura
-- de las tablas. Solo políticas RLS de orders/order_items.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Quitar la fabricación de pedidos desde el cliente
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "customer creates orders"          ON public.orders;
DROP POLICY IF EXISTS "customer inserts own order items" ON public.order_items;

-- ------------------------------------------------------------
-- 2. Asegurar que RLS esté activo (idempotente)
-- ------------------------------------------------------------
ALTER TABLE public.orders      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 3. Política explícita de admin (defensa en profundidad) — FOR ALL
-- ------------------------------------------------------------
-- Mismo patrón exacto que ya usan categories / promotions / pqrsf / returns
-- / order_status_history en este repo. is_admin() es SECURITY DEFINER, así
-- que funciona dentro de la evaluación de la policy.
DROP POLICY IF EXISTS "admin manages all orders" ON public.orders;
CREATE POLICY "admin manages all orders"
  ON public.orders
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin manages all order items" ON public.order_items;
CREATE POLICY "admin manages all order items"
  ON public.order_items
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------
-- 4. Las políticas de LECTURA de cliente NO se tocan. Para que quede
--    explícito y por robustez ante un esquema base que no las tuviera con
--    ese nombre exacto, se recrean idempotentemente con la MISMA lógica.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "customer sees own orders" ON public.orders;
CREATE POLICY "customer sees own orders"
  ON public.orders
  FOR SELECT
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer sees own order items" ON public.order_items;
CREATE POLICY "customer sees own order items"
  ON public.order_items
  FOR SELECT
  USING (
    order_id IN (SELECT id FROM public.orders WHERE profile_id = auth.uid())
  );

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   -- 1. RLS activo y solo las políticas esperadas:
--   SELECT relname, relrowsecurity
--   FROM pg_class WHERE relname IN ('orders','order_items');
--   -- Esperado: relrowsecurity = true en ambas.
--
--   SELECT tablename, policyname, cmd, roles
--   FROM pg_policies
--   WHERE tablename IN ('orders','order_items')
--   ORDER BY tablename, cmd;
--   -- Esperado por tabla: 1 SELECT de cliente + 1 ALL de admin.
--   -- NO debe existir ninguna policy de INSERT/UPDATE/DELETE para
--   -- anon/authenticated que NO sea la de admin. Si aparece alguna otra
--   -- (heredada del esquema base con otro nombre) -> reportarla y evaluar
--   -- eliminarla en una migración de seguimiento.
--
--   -- 2. Desde una sesión authenticated normal (o PostgREST + anon key):
--   --    POST /rest/v1/orders {...}  -> 401/403 (RLS: new row violates
--   --    row-level security policy). Ya NO fabrica pedidos.
--
--   -- 3. Admin -> Pedidos: listar, abrir un pedido y cambiar su estado
--   --    (Empacado/Enviado/…) debe seguir funcionando igual.
--
--   -- 4. Mi Cuenta -> Pedidos: el cliente sigue viendo SUS pedidos.
--
--   -- 5. Checkout real (sandbox Wompi): un pago APPROVED sigue creando la
--   --    orden vía finalize_wompi_payment_attempt (service_role, ignora RLS).
-- ============================================================
