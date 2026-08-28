# Migración del carrito a server-side / híbrido

Estado del carrito hoy: **client-side como fuente de verdad**
(`localStorage`/`sessionStorage`), con **doble escritura best-effort al
servidor** desde la Fase 1 (`public.carts` / `public.cart_items` como
espejo, nunca como autoridad todavía).

- Invitados → `sessionStorage`; autenticados → `localStorage`.
- Código: `lib/cart/cart_storage.ts`, `lib/cart/cart_store.ts`,
  `lib/cart/cart_utils.ts`, `types/cart.ts`, `contexts/CartContext.tsx`.
- Identidad de línea (`isSameLine` en `cart_utils.ts`):
  `(productType, productId, variantId, size)`.
- El precio, el descuento, el envío gratis y el stock **no** son autoridad del
  carrito: se resuelven server-side y `prepare_wompi_payment` fija el importe
  final. El "carrito abandonado" del negocio se basa hoy en `payment_attempts`
  (`lib/constants/abandoned_cart.ts`, `admin_list_customers`), no en un carrito
  real.

## Fase 0 — infraestructura de base de datos (implementada, **sin activar**)

Migración: `supabase/migrations/20260926000000_cart_server_phase0_schema.sql`
Verificación: `supabase/manual_verification/cart_server_phase0.sql`

Crea `public.carts` y `public.cart_items` con toda la integridad necesaria
(identidad exclusiva `profile_id` XOR `guest_token` — renombrada a
`guest_token_hash` en Fase 1 —, unicidad de carrito `active` por identidad,
identidad de línea única, `quantity > 0`, `ON DELETE CASCADE`, RLS deny-all
+ `SELECT` admin). En Fase 0 la aplicación no leía ni escribía estas tablas.

No incluido en Fase 0 (a propósito): RPCs de operación (→ Fase 1), cookie
del guest token (→ Fase 1), cron de expiración `active → abandoned` y
borrado definitivo (→ fase posterior; el esquema ya lo soporta:
`status`, `last_activity_at`, `expires_at`, índice
`carts_status_last_activity_idx`).

## Fase 1 — doble escritura best-effort al servidor (implementada; local sigue siendo la fuente de verdad)

Migración: `supabase/migrations/20260927000000_cart_server_phase1_rpcs.sql`
Verificación: `supabase/manual_verification/cart_server_phase1.sql`
Cliente: `lib/cart/cart_server_sync.ts`, `lib/cart/cart_server_identity.ts`,
`lib/actions/cart_actions.ts`, y 5 líneas añadidas en `lib/cart/cart_store.ts`.

`localStorage`/`sessionStorage` **sigue siendo la fuente de verdad**. Cada
mutación local se refleja de forma asíncrona y tolerante a fallos en
`public.carts` / `public.cart_items`. Si el servidor falla, el carrito local
no se altera; el error solo se registra (server: `console.error`; cliente:
`console.warn` solo en `development`).

### Decisiones tomadas (cerraban puntos abiertos de Fase 0)

- **`guest_token` → SHA-256.** La migración renombra
  `carts.guest_token` → `carts.guest_token_hash` (RENAME, no DROP; las tablas
  están vacías). El token opaco de 256 bits vive **solo** en la cookie
  HttpOnly `mdc_gc`; la base guarda `sha256(token)`. Nunca se registra el
  token en claro.
- **Cookie de invitado**: `mdc_gc`, `HttpOnly` + `SameSite=Lax` + `Secure`
  en producción + `Path=/` + `maxAge` 90 días (rolling: se refresca en cada
  mutación de invitado). Se genera/lee/borra solo desde Server Actions
  (`cart_server_identity.ts`). El navegador no puede leerla.
- **Forma de sincronización**: 6 RPCs granulares + una cola con **debounce
  de 400 ms** y coalescing en `cart_server_sync.ts` (una ráfaga de +/- en
  una línea colapsa; los `add` consecutivos de una línea se suman; `clear`
  descarta lo pendiente). No se añadió `cart_replace_all`.

### RPCs (`SECURITY DEFINER`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE ... TO service_role`)

Solo las ejecuta el cliente `service_role` desde el servidor de Next
(`createAdminClient`, nunca en el bundle del navegador). La identidad
(`p_profile_id` desde `auth.getUser()`, `p_guest_token_hash` desde la cookie
HttpOnly) la deriva y valida el servidor — el navegador nunca la envía.

- `cart_get(p_profile_id, p_guest_token_hash)` — líneas del carrito active;
  no crea nada; no expone precio/stock. **Expuesta pero NO cableada a la UI**
  (Fase 1 no hidrata desde el servidor).
- `cart_add_item(...)` — `addOrMergeItem` + `clampQuantity`; crea el carrito
  en la 1ª mutación; `INSERT ... ON CONFLICT DO UPDATE` (suma) atómico;
  valida coherencia producto/variante/talla contra `tshirt_variants` /
  `cap_variants` / `combo`+`combo_sizes`.
- `cart_set_quantity(...)` — `updateItemQuantity` (clamp > 0 actualiza,
  ≤ 0 elimina).
- `cart_remove_item(...)` — `removeCartItem`.
- `cart_clear(...)` — vacía líneas; conserva la fila `carts` como `active`.
- `cart_merge_guest_into_account(p_profile_id, p_guest_token_hash)` —
  `mergeCartsOnLogin`. Atómico (`FOR UPDATE` sobre todos los carritos active
  de ambas identidades) e idempotente (2ª llamada → `noop`; el carrito de
  invitado queda `status = 'merged'`). Caso A: reasigna el carrito de
  invitado si la cuenta no tiene uno; Caso B: fusiona línea por línea.
- Helper interno `cart_resolve_active_id(...)` — sin `GRANT` para nadie.

Cada mutación actualiza `carts.last_activity_at`.

### Cableado en el cliente

- `cart_store.ts`: tras cada mutación local (`addCartItem`,
  `setCartItemQuantity`, `removeCartItemFromStore`, `clearCartStore`) se
  encola el reflejo server-side. `refreshCartItemsStock` **no** se refleja
  (reconciliación de stock del cliente, no acción del usuario; el servidor
  no es autoridad de stock en Fase 1).
- Merge al iniciar sesión: el listener de `onIdentityChange` sigue haciendo
  el merge **local** (`mergeCartsOnLogin`, lo que ve el usuario) y además
  dispara `syncMergeGuestIntoAccount()`. Orden: (1) suspende el flush
  automático y espera cualquier flush en curso, (2) llama a la RPC de merge
  (idempotente; borra la cookie de invitado al terminar), (3) recién
  entonces vacía las ops que quedaron pendientes — así un `set`/`remove`
  pendiente aplica sobre líneas que el merge ya creó en el carrito de la
  cuenta, en vez de perderse contra un carrito de cuenta vacío.
- `getServerCartItemsSnapshot()` sigue devolviendo `[]` (stub): Fase 1 no
  cambia la hidratación.

### Sin tocar (fases posteriores)

Checkout / `prepare_wompi_payment` (sigue con `p_items`) / reservas de stock
/ Wompi / `orders` / MailerLite / newsletter / favoritos / Admin Customers
/ `converted` / `abandoned` / expiración / hard delete / cron / Admin
"Carrito actual" / servidor como fuente de verdad.

## Divergencias / limitaciones conocidas y acotadas (Fase 1)

Todas son inconsistencias del **espejo** server-side. Ninguna afecta el
carrito local (fuente de verdad), el checkout ni la seguridad/integridad.

- **Carrera al crear la cookie `mdc_gc` (LOW).** Dos requests concurrentes
  de un visitante nuevo SIN cookie (p.ej. dos pestañas abiertas casi a la
  vez en la primera visita) generan cada una su token y su `Set-Cookie`;
  gana la última. El otro token queda con un carrito de invitado huérfano
  (`status = 'active'`, nadie lo referencia). No es un problema de
  seguridad (ningún carrito queda expuesto) ni de integridad (hashes
  distintos, sin violación de índice); solo un carrito huérfano + un espejo
  incompleto para esa sesión. Dentro de una misma pestaña la cola de
  `cart_server_sync` serializa los flushes, así que el caso realista es
  multi-pestaña en el primer toque. **Mitigación recomendada (no aplicada
  en esta fase para no tocar `proxy.ts`/auth):** inicializar `mdc_gc` en
  `proxy.ts` en las navegaciones de documento (`sec-fetch-dest: document`)
  que no la traigan, con `crypto.getRandomValues` (Edge). Reduce la ventana
  a "varias pestañas en los ~100 ms de la primera visita". El barrido de
  carritos abandonados de Fase 2 recolectará los huérfanos.
- **`refreshCartItemsStock` no se sincroniza**: un recorte/retiro de línea
  por stock queda pendiente en el servidor hasta la próxima mutación real de
  esa línea.
- **Merge server-side sin re-clamp de stock**: `cart_merge_guest_into_account`
  suma cantidades sin reaplicar el clamp de disponibilidad (el carrito no
  persiste el stock por línea). El merge local sí lo aplica y es lo que ve
  el usuario; la próxima mutación resincroniza.
- **`add` con clamp a 0**: el servidor no persiste la línea (la tabla tiene
  `CHECK quantity > 0`); el carrito local sí guardaría una línea en 0 en ese
  caso degenerado.
- **Talla no validada contra la variante (tshirt/cap)**: `cart_add_item`
  valida que `variant_id` pertenezca al `product_id`, pero no que `size`
  coincida con `tshirt_variants.size` / `cap_variants.size`. El cliente
  siempre envía `variantId` y `size` de la MISMA variante seleccionada
  (`types/cart.ts`), y `service_role` reenvía ese `CartItem` tal cual, así
  que un par incoherente no puede originarse. Combo SÍ valida la talla
  (contra `combo_sizes`, porque no hay tabla de variantes). Fase 2 debería
  agregar la validación de talla si acepta input más laxo.
- **Merge fallido / logout**: si `cart_merge_guest_into_account` falla
  (red), la cookie de invitado no se borra y su carrito queda `active`; el
  siguiente login reintenta el merge (idempotente). Tras un logout sin
  merge previo exitoso, la cookie preexistente reutiliza ese carrito de
  invitado en el servidor (el local arranca vacío, que es lo correcto).
- **Deriva del espejo por op perdida**: si un `add` no llega al servidor
  (fallo) y luego un `set`/`remove` de esa misma línea sí, el `set`/`remove`
  es un no-op server-side y la línea queda ausente del espejo hasta el
  próximo `add`. Fase 2 (hidratar/reconciliar desde `cart_get`) lo corrige.

## Fase 2 y posteriores (no diseñadas)

Servidor como fuente de verdad (hidratar/reconciliar desde `cart_get`),
inicialización de `mdc_gc` en `proxy.ts`, validación de talla en
`cart_add_item`, panel Admin "carrito actual", cron `active → abandoned`
sobre carritos reales, "carrito abandonado" basado en `carts`, migrar el
checkout a `p_cart_id`, limpieza definitiva de `converted/merged/abandoned`
vencidos.

## Notas de diseño heredadas

- **`variant_id` / `size` nullable** en `cart_items`: el esquema los deja
  `NULL`-ables; el carrito client-side siempre los envía no-nulos. El índice
  `cart_items_unique_line` (Fase 0) usa `COALESCE` para que dos líneas con
  `NULL` cuenten como la misma. Las RPCs de Fase 1 igualan líneas con
  `IS NOT DISTINCT FROM` sobre `variant_id`/`size` (mismo efecto) y hacen
  `UPDATE`-luego-`INSERT` bajo el lock del carrito, sin `ON CONFLICT`.
- **`NULLS NOT DISTINCT` descartado** a favor del índice con `COALESCE`
  (explícito e independiente de la versión de Postgres).
