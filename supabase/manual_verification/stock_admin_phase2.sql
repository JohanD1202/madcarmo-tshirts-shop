-- ============================================================
-- Verificación manual — Admin -> Stock (Fase 2)
-- ============================================================
-- Igual que supabase/manual_verification/stock_reservations_phase1.sql:
-- NO es una migración, es para pegar en el SQL Editor de Supabase después
-- de aplicar 20260907000000_admin_stock_management.sql. No hay pgTAP ni
-- Supabase local en este repo — vitest (lib/actions/admin_stock_actions.test.ts)
-- solo cubre las Server Actions mockeando el servicio; NUNCA demuestra
-- atomicidad real de Postgres ni que is_admin() de verdad bloquee a un
-- usuario no-admin. Eso es lo que prueba este script.
--
-- DIFERENCIA IMPORTANTE con el script de Fase 1: admin_set_tshirt_variant_stock
-- valida auth.uid() (sesión real), a diferencia de las funciones de Fase 1
-- (invocadas por el checkout/webhook, sin depender de quién esté logueado
-- en el SQL Editor). Por eso este script necesita SIMULAR una sesión antes
-- de poder probar nada — ver PASO 0.
--
-- PASO 0 — antes de correr nada: obtén un UUID real de un admin.
--   SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1;
-- Reemplaza TODAS las apariciones de '<ADMIN_UUID>' más abajo por ese id
-- (usa buscar/reemplazar en tu editor de SQL antes de pegar).
--
-- Cada bloque termina en ROLLBACK: no queda ningún dato de prueba ni
-- ajuste de sesión (SET LOCAL se revierte solo al terminar la transacción,
-- sea COMMIT o ROLLBACK). RESET ROLE dentro de un bloque vuelve a la
-- sesión al rol original (postgres) sin esperar al final de la
-- transacción — se usa cuando el bloque necesita alternar entre "actuar
-- como el admin/no-admin simulado" y "verificar el resultado con
-- privilegios completos", ya que tshirt_variant_stock no es legible por
-- `authenticated` (ver RLS de Fase 1) ni siquiera para confirmar que un
-- intento rechazado no cambió nada.
-- ============================================================

-- ============================================================
-- BLOQUE 1 — Ciclo completo como administrador: inicializar, aumentar,
-- disminuir, protección on_hand >= reserved, movimientos.
-- ============================================================
BEGIN;

-- Limpieza PREVIA como superusuario (postgres): tshirt_variant_stock no
-- tiene ninguna policy de escritura para `authenticated` (ver Fase 1), así
-- que un DELETE hecho DESPUÉS de cambiar de rol sería un no-op silencioso
-- de RLS, no un borrado real — dejaría estado corrupto entre corridas.
DO $$
DECLARE
  v_variant_id UUID;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;
  IF v_variant_id IS NULL THEN
    RAISE EXCEPTION 'No hay ninguna tshirt_variants en la base — crea al menos una camiseta con variantes antes de correr esta verificación';
  END IF;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
END $$;

-- Deja al resto de la transacción corriendo con los permisos reales de un
-- usuario autenticado (no del superusuario postgres) — misma verificación
-- de sesión que hace PostgREST en producción.
SELECT set_config('request.jwt.claim.sub', '<ADMIN_UUID>', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_variant_id     UUID;
  v_result         RECORD;
  v_movement_count INT;
  v_movement_type  TEXT;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  RAISE NOTICE '--- Usando variante % ---', v_variant_id;

  -------------------------------------------------------------
  -- 1. Inicializar (variante sin fila de stock todavía)
  -------------------------------------------------------------
  SELECT * INTO v_result FROM public.admin_set_tshirt_variant_stock(v_variant_id, 10, 'Carga inicial');
  ASSERT v_result.on_hand = 10 AND v_result.reserved = 0 AND v_result.available = 10, 'Inicializar debía dejar on_hand=10 reserved=0';
  ASSERT v_result.movement_id IS NOT NULL, 'Inicializar (0 -> 10) debía registrar un movimiento';

  SELECT movement_type, quantity_delta INTO v_movement_type, v_movement_count
  FROM public.inventory_movements WHERE id = v_result.movement_id;
  ASSERT v_movement_type = 'restock' AND v_movement_count = 10, 'Inicializar debía registrar restock +10';
  RAISE NOTICE 'OK 1: inicializar variante no gestionada -> on_hand=10, movimiento restock +10';

  -------------------------------------------------------------
  -- 2. Aumentar stock
  -------------------------------------------------------------
  SELECT * INTO v_result FROM public.admin_set_tshirt_variant_stock(v_variant_id, 15, 'Reposición');
  ASSERT v_result.on_hand = 15, 'Aumentar debía dejar on_hand=15';

  SELECT movement_type, quantity_delta INTO v_movement_type, v_movement_count
  FROM public.inventory_movements WHERE id = v_result.movement_id;
  ASSERT v_movement_type = 'restock' AND v_movement_count = 5, 'Aumentar (10 -> 15) debía registrar restock +5';
  RAISE NOTICE 'OK 2: aumentar stock -> on_hand=15, movimiento restock +5';

  -------------------------------------------------------------
  -- 3. Disminuir stock
  -------------------------------------------------------------
  SELECT * INTO v_result FROM public.admin_set_tshirt_variant_stock(v_variant_id, 12, 'Corrección de inventario');
  ASSERT v_result.on_hand = 12, 'Disminuir debía dejar on_hand=12';

  SELECT movement_type, quantity_delta INTO v_movement_type, v_movement_count
  FROM public.inventory_movements WHERE id = v_result.movement_id;
  ASSERT v_movement_type = 'adjustment' AND v_movement_count = -3, 'Disminuir (15 -> 12) debía registrar adjustment -3';
  RAISE NOTICE 'OK 3: disminuir stock -> on_hand=12, movimiento adjustment -3';

  -------------------------------------------------------------
  -- 4. Reingresar el mismo valor: NO debe crear un movimiento vacío
  -------------------------------------------------------------
  SELECT COUNT(*) INTO v_movement_count FROM public.inventory_movements WHERE variant_id = v_variant_id;
  SELECT * INTO v_result FROM public.admin_set_tshirt_variant_stock(v_variant_id, 12, 'Sin cambios');
  ASSERT v_result.movement_id IS NULL, 'Reingresar el mismo on_hand no debía generar movement_id';
  ASSERT (SELECT COUNT(*) FROM public.inventory_movements WHERE variant_id = v_variant_id) = v_movement_count,
    'Reingresar el mismo on_hand no debía insertar una fila nueva en inventory_movements';
  RAISE NOTICE 'OK 4: reingresar el mismo stock no duplica movimientos';

  -------------------------------------------------------------
  -- 5. No permitir stock negativo
  -------------------------------------------------------------
  BEGIN
    PERFORM public.admin_set_tshirt_variant_stock(v_variant_id, -1, NULL);
    RAISE EXCEPTION 'No debía permitirse on_hand negativo';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%no puede ser negativo%' THEN
      RAISE NOTICE 'OK 5: on_hand negativo rechazado (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 2 — Protección crítica: on_hand no puede quedar por debajo de
-- reserved (requiere una reserva real, creada ANTES de simular la sesión
-- de admin: reserve_tshirt_variant_stock solo es invocable por el dueño
-- de las funciones de Fase 1, nunca por el rol `authenticated`).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_variant_id UUID;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_variant_id, 5, 0);

  -- Corre TODAVÍA como postgres/superusuario (antes de SET LOCAL ROLE más
  -- abajo): reserve_tshirt_variant_stock no tiene ningún GRANT a
  -- `authenticated`, a propósito (ver 20260906010000) — solo su dueño
  -- puede invocarla directamente.
  PERFORM public.reserve_tshirt_variant_stock(v_variant_id, 3);

  RAISE NOTICE '--- Variante % con on_hand=5 reserved=3 (disponible=2) ---', v_variant_id;
END $$;

-- Ahora sí, simula la sesión de administrador para probar la RPC de Admin.
SELECT set_config('request.jwt.claim.sub', '<ADMIN_UUID>', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_variant_id UUID;
  v_reserved   INT;
  v_on_hand    INT;
BEGIN
  -- tshirt_variants es públicamente legible (a diferencia de
  -- tshirt_variant_stock): se deriva por acá, nunca leyendo
  -- tshirt_variant_stock antes de tiempo.
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5 AND v_reserved = 3, 'Setup del bloque 2 incorrecto';

  -- Intentar dejar on_hand=2 (< reserved=3) debe fallar SIN modificar nada.
  BEGIN
    PERFORM public.admin_set_tshirt_variant_stock(v_variant_id, 2, NULL);
    RAISE EXCEPTION 'No debía permitirse on_hand=2 con reserved=3';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%no puede ser menor que las unidades actualmente reservadas%' THEN
      RAISE NOTICE 'OK: bloqueado correctamente (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5 AND v_reserved = 3, 'El intento rechazado NO debía modificar on_hand ni reserved';
  ASSERT NOT EXISTS (SELECT 1 FROM public.inventory_movements WHERE variant_id = v_variant_id),
    'El intento rechazado NO debía registrar ningún movimiento';

  -- on_hand=3 (= reserved) SÍ debe permitirse (el límite es "no menor que", no "mayor que").
  PERFORM public.admin_set_tshirt_variant_stock(v_variant_id, 3, NULL);
  SELECT on_hand INTO v_on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3, 'on_hand = reserved debía permitirse';

  RAISE NOTICE 'OK: protección on_hand >= reserved verificada de punta a punta';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 3 — Un usuario autenticado NO admin debe ser rechazado
-- server-side (no solo por la UI), y la vista de listado no debe filtrar
-- montos reales hacia él.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_variant_id UUID;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;
  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_variant_id, 5, 0);
END $$;

-- UUID sintético, deliberadamente NO presente en profiles (o presente con
-- role <> 'admin' si prefieres probar con un cliente real: en ambos casos
-- is_admin() debe dar FALSE).
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_variant_id UUID;
BEGIN
  -- De nuevo vía tshirt_variants (pública): tshirt_variant_stock no es
  -- legible para este rol, así que ni siquiera podría "descubrir" el id
  -- por ahí — exactamente el comportamiento que se quiere verificar.
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  BEGIN
    PERFORM public.admin_set_tshirt_variant_stock(v_variant_id, 999, NULL);
    RAISE EXCEPTION 'Un usuario no-admin NO debía poder modificar el inventario';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Solo un administrador puede modificar el inventario' THEN
      RAISE NOTICE 'OK: usuario no-admin correctamente rechazado (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;
END $$;

-- Bonus: la VISTA de listado también respeta la sesión — como no-admin,
-- on_hand/reserved/available deben llegar en NULL para la variante que SÍ
-- está gestionada (nunca los montos reales), aunque is_managed siga en
-- TRUE (la fila existe, solo los números están protegidos por RLS vía
-- security_invoker=true).
DO $$
DECLARE
  v_variant_id UUID;
  v_on_hand    NUMERIC;
  v_is_managed BOOLEAN;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  SELECT on_hand, is_managed INTO v_on_hand, v_is_managed
  FROM public.admin_tshirt_variant_stock WHERE variant_id = v_variant_id;

  ASSERT v_on_hand IS NULL, 'Un usuario no-admin consultando la vista NO debía ver on_hand real (security_invoker debe estar aplicando la RLS de tshirt_variant_stock)';
  RAISE NOTICE 'OK: la vista oculta on_hand real a un usuario no-admin (is_managed visto por él = %)', v_is_managed;
END $$;

-- Vuelve a privilegios completos para poder verificar el estado real antes
-- del ROLLBACK (tshirt_variant_stock no es legible como `authenticated`).
RESET ROLE;

DO $$
DECLARE
  v_variant_id UUID;
  v_on_hand    INT;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;
  SELECT on_hand INTO v_on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5, 'El intento del usuario no-admin no debía haber modificado el stock real (verificado con privilegios completos)';
  RAISE NOTICE 'OK: el stock real sigue en 5 — el intento no-admin no modificó nada';
END $$;

ROLLBACK;

-- ============================================================
-- Concurrencia: el ajuste de Admin comparte la MISMA protección atómica
-- que Fase 1 (SELECT ... FOR UPDATE antes de decidir) — no hace falta
-- repetir la prueba de dos sesiones simultáneas de
-- stock_reservations_phase1.sql: cualquier UPDATE concurrente sobre la
-- misma fila de tshirt_variant_stock (una reserva de checkout entrando al
-- mismo tiempo que un admin editando) ya queda serializado por ese mismo
-- mecanismo, verificado en la Fase 1.
-- ============================================================
