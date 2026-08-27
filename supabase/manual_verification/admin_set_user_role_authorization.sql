-- ============================================================
-- Verificación manual — admin_set_user_role: el actor DEBE ser admin
-- (refuerzo pedido sobre 20260922000000_admin_customers_role_management.sql)
-- ============================================================
-- NO es una migración: pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar 20260922000000. Todo corre dentro de una transacción que termina
-- en ROLLBACK — no persiste ningún cambio de rol.
--
-- Demuestra que la propia RPC (no solo la Server Action con requireAdmin())
-- valida que p_actor_id corresponde AHORA MISMO a un profile con
-- role = 'admin':
--   Caso 1  actor = UUID que no existe en profiles      -> 'unauthorized'
--   Caso 2  actor = profile existente con role='customer'-> 'unauthorized'
--   En ambos: el role del usuario objetivo NO cambia.
--   Caso 3  (control positivo) actor = admin real        -> 'updated'
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_admin_a       UUID;
  v_admin_b       UUID;
  v_fake_actor    UUID := gen_random_uuid();
  v_customer_id   UUID := gen_random_uuid();
  v_status        TEXT;
  v_role_before   TEXT;
  v_role_after    TEXT;
  v_admin_count   INT;
BEGIN
  SELECT count(*) INTO v_admin_count FROM public.profiles WHERE role = 'admin';
  IF v_admin_count < 2 THEN
    RAISE EXCEPTION 'Se necesitan al menos 2 admins en profiles para este script (hay %).', v_admin_count;
  END IF;

  SELECT id INTO v_admin_a FROM public.profiles WHERE role = 'admin' ORDER BY id LIMIT 1;
  SELECT id INTO v_admin_b FROM public.profiles WHERE role = 'admin' AND id <> v_admin_a ORDER BY id LIMIT 1;

  -- profiles.id referencia auth.users(id): para tener un "actor existente
  -- pero NO admin" reusamos v_admin_b y lo bajamos a 'customer' vía la
  -- propia RPC (con un actor admin válido). Todo se revierte en el ROLLBACK.
  SELECT status INTO v_status FROM public.admin_set_user_role(v_admin_a, v_admin_b, 'customer');
  IF v_status <> 'updated' THEN
    RAISE EXCEPTION 'Precondición fallida: no se pudo preparar un customer (status=%).', v_status;
  END IF;
  -- Ahora v_admin_b tiene role = 'customer'.

  -- ----- Caso 1: actor = UUID inexistente en profiles -----
  SELECT role INTO v_role_before FROM public.profiles WHERE id = v_admin_a;
  SELECT status INTO v_status FROM public.admin_set_user_role(v_fake_actor, v_admin_a, 'customer');
  SELECT role INTO v_role_after FROM public.profiles WHERE id = v_admin_a;

  IF v_status <> 'unauthorized' THEN
    RAISE EXCEPTION 'Caso 1 FALLÓ: esperaba unauthorized, obtuvo %.', v_status;
  END IF;
  IF v_role_before IS DISTINCT FROM v_role_after THEN
    RAISE EXCEPTION 'Caso 1 FALLÓ: el rol del objetivo cambió de % a %.', v_role_before, v_role_after;
  END IF;
  RAISE NOTICE 'Caso 1 OK: actor inexistente -> unauthorized, rol del objetivo intacto (%).', v_role_after;

  -- ----- Caso 2: actor = profile existente con role = 'customer' -----
  SELECT role INTO v_role_before FROM public.profiles WHERE id = v_admin_a;
  SELECT status INTO v_status FROM public.admin_set_user_role(v_admin_b, v_admin_a, 'customer');
  SELECT role INTO v_role_after FROM public.profiles WHERE id = v_admin_a;

  IF v_status <> 'unauthorized' THEN
    RAISE EXCEPTION 'Caso 2 FALLÓ: esperaba unauthorized, obtuvo %.', v_status;
  END IF;
  IF v_role_before IS DISTINCT FROM v_role_after THEN
    RAISE EXCEPTION 'Caso 2 FALLÓ: el rol del objetivo cambió de % a %.', v_role_before, v_role_after;
  END IF;
  RAISE NOTICE 'Caso 2 OK: actor con role=customer -> unauthorized, rol del objetivo intacto (%).', v_role_after;

  -- ----- Caso 3: control positivo — actor admin real -----
  -- v_admin_a sigue siendo admin; lo usamos como actor para promover de
  -- vuelta a v_admin_b (customer -> admin).
  SELECT status INTO v_status FROM public.admin_set_user_role(v_admin_a, v_admin_b, 'admin');
  SELECT role INTO v_role_after FROM public.profiles WHERE id = v_admin_b;

  IF v_status <> 'updated' THEN
    RAISE EXCEPTION 'Caso 3 FALLÓ: esperaba updated, obtuvo %.', v_status;
  END IF;
  IF v_role_after <> 'admin' THEN
    RAISE EXCEPTION 'Caso 3 FALLÓ: el rol quedó en % en vez de admin.', v_role_after;
  END IF;
  RAISE NOTICE 'Caso 3 OK: actor admin real -> updated (rol del objetivo = %).', v_role_after;

  RAISE NOTICE 'TODOS LOS CASOS OK. (Se revierte todo con el ROLLBACK.)';
END $$;

ROLLBACK;
