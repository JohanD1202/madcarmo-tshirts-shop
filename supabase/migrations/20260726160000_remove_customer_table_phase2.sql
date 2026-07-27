-- ============================================================
-- Migration: remove public.customer (FASE 2)
-- ============================================================
-- Contexto:
--   FASE 1 (20260726150000_checkout_database_refactor.sql) ya se
--   ejecutó exitosamente en producción: agregó orders.profile_id,
--   hizo el backfill desde customer.profile_id, y reescribió las
--   RLS de orders/order_items/payment para depender de profile_id en
--   vez de un join a customer. orders.customer_id y public.customer
--   quedaron intactos a propósito, solo por compatibilidad temporal
--   mientras el código de aplicación se adaptaba.
--
--   Esta migración es la FASE 2: elimina esa compatibilidad
--   temporal por completo. No cambia el modelo de datos más allá de
--   retirar lo que ya quedó redundante desde la FASE 1.
--
-- Auditoría previa (obligatoria antes de escribir esta migración):
--   Se buscó en todo el proyecto (código, tipos, componentes,
--   servicios, RLS, funciones, triggers) cualquier referencia a
--   `customer` / `orders.customer_id`. Resultado:
--
--   1. app/admin/page.tsx hacía `.from('customer')` para contar
--      clientes en el dashboard de administración. Ya se corrigió
--      (fuera de esta migración, en el propio código) para consultar
--      `profiles` filtrado por `role = 'customer'`.
--
--   2. public.handle_new_user() — el trigger que corre en cada
--      registro de usuario nuevo (on_auth_user_created AFTER INSERT
--      ON auth.users) — hacía `INSERT INTO public.customer
--      (profile_id) VALUES (NEW.id)` además de insertar en
--      `profiles`. Esta función nunca estuvo versionada en ninguna
--      migración de este repo (vivía solo en la base). Es una
--      dependencia real y crítica: si se elimina `customer` sin
--      corregirla primero, el próximo registro de usuario fallaría
--      en el trigger y rompería el signup en producción. Se corrige
--      en la PARTE 1 de esta misma migración, antes de tocar
--      `customer`.
--
--   3. Las policies "customer sees own orders/order items/payment/
--      order status history" y "customer creates/inserts..." son
--      solo nombres — su lógica ya depende exclusivamente de
--      orders.profile_id desde la FASE 1 y no referencian
--      public.customer en ningún USING/WITH CHECK. No requieren
--      cambio para poder eliminar la tabla.
--
--   4. Nada más en el proyecto (tipos TypeScript, servicios, RPC,
--      vistas, seeds, config, edge functions) referencia `customer`
--      ni `customer_id`. La aplicación ya fue probada después de la
--      FASE 1 y funciona correctamente, según confirmación del
--      equipo.
--
-- Por qué es seguro eliminarla ahora:
--   - orders.customer_id ya no es la fuente de autorización de
--     ninguna policy (reemplazada por profile_id en FASE 1).
--   - El único INSERT que la poblaba (handle_new_user) se corrige en
--     esta misma migración, en la misma transacción, antes del DROP.
--   - orders.customer_id es la única columna de todo el esquema que
--     referencia customer(id); al eliminarla no queda ninguna FK
--     apuntando a la tabla.
--   - No hay vistas, funciones RPC ni triggers adicionales que la
--     usen.
--
-- Alcance (nada más se toca):
--   PARTE 1 — corrige public.handle_new_user() para que deje de
--             insertar en public.customer.
--   PARTE 2 — elimina la FK, la columna orders.customer_id (y con
--             ella, automáticamente, cualquier índice definido
--             exclusivamente sobre esa columna — no existe ninguno
--             hoy, pero DROP COLUMN lo cubriría igual) y la tabla
--             public.customer (lo que también elimina, de forma
--             automática, cualquier policy o índice propio de esa
--             tabla).
--
--   No se modifica ningún otro objeto del esquema.
-- ============================================================

BEGIN;


-- ============================================================
-- PARTE 1 — Corregir handle_new_user()
-- ============================================================
-- Se re-crea la función quitando únicamente el INSERT hacia
-- public.customer. El INSERT hacia public.profiles (que sí sigue
-- siendo necesario) queda intacto, igual que la firma de la función
-- y el trigger que la invoca (on_auth_user_created no se toca: sigue
-- apuntando a esta misma función por nombre).
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (NEW.id, 'customer');

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user IS 'Crea automáticamente la fila de profiles al registrarse un usuario. Ya no crea fila en customer: la tabla se eliminó en la FASE 2 de retiro de public.customer.';


-- ============================================================
-- PARTE 2 — Eliminar orders.customer_id y public.customer
-- ============================================================
-- Orden de operaciones: primero la FK (evita cualquier ambigüedad
-- sobre qué se elimina primero), luego la columna (DROP COLUMN
-- también arrastra cualquier índice que dependiera solo de ella),
-- y por último la tabla — para ese punto ya no queda ninguna FK
-- apuntando a customer(id), así que no hace falta CASCADE.
-- ============================================================

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_customer_id_fkey;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS customer_id;

-- DROP TABLE elimina automáticamente, junto con la tabla, sus
-- policies y cualquier índice propio (RLS y policies no sobreviven a
-- una tabla eliminada). No es necesario un DROP POLICY previo.
DROP TABLE IF EXISTS public.customer;


COMMIT;
