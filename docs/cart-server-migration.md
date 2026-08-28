# Migración del carrito a server-side / híbrido

Estado del carrito hoy: **100% client-side**.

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
(identidad exclusiva `profile_id` XOR `guest_token`, unicidad de carrito
`active` por identidad, identidad de línea única, `quantity > 0`, `ON DELETE
CASCADE`, RLS deny-all + `SELECT` admin). **La aplicación no lee ni escribe
estas tablas.** Nada cambia en runtime.

No incluido en Fase 0 (a propósito):

- RPCs de operación del carrito → Fase 1 (su lógica debe reflejar
  `cart_utils.ts`; crearlas sin consumidor sería código muerto).
- Cookie / middleware del `guest_token` → Fase 1.
- Cron de expiración `active → abandoned` y borrado definitivo → fase
  posterior (el esquema ya lo soporta: `status`, `last_activity_at`,
  `expires_at`, índice `carts_status_last_activity_idx`).

## Fase 1 — carrito server-side detrás de las mismas APIs de cliente (propuesta, **pendiente de aprobación**)

Objetivo: que `carts` sea la fuente de verdad **sin** cambiar la superficie
que consume la UI (`useCart()` y `CartContext`).

1. **`guest_token`**: generar 256 bits aleatorios opacos, guardarlo en una
   cookie `httpOnly`/`SameSite=Lax` desde una Route Handler o el middleware.
   Decidir antes: **guardar el token en claro vs. su hash** en la columna
   `carts.guest_token` (ver "Riesgos").
2. **RPCs `SECURITY DEFINER`** (`REVOKE ALL` + `GRANT EXECUTE` a
   `service_role`; se llaman desde el servidor de Next, nunca desde el
   navegador), que repliquen exactamente `cart_utils.ts`:
   - `cart_get(p_profile_id, p_guest_token)`
   - `cart_add_item(...)` — usa `addOrMergeItem` (suma cantidades en línea
     existente, línea nueva al principio) + `clampQuantity`.
   - `cart_set_quantity(...)` — `updateItemQuantity` (0 ⇒ elimina la línea).
   - `cart_remove_item(...)` — `removeCartItem`.
   - `cart_clear(p_cart_id)`.
   - `cart_merge_guest_into_account(p_profile_id, p_guest_token)` —
     `mergeCartsOnLogin`; marca el carrito de invitado `status = 'merged'`.
   Cada mutación actualiza `carts.last_activity_at`.
3. **Sincronización navegador ↔ servidor**: `cart_store.ts` pasa de leer/
   escribir `Storage` a llamar a estas RPCs, manteniendo una copia local
   como caché optimista. `getServerCartItemsSnapshot()` (hoy siempre vacío)
   deja de ser un stub.
4. **Merge al iniciar sesión**: el listener de `onIdentityChange` en
   `cart_store.ts` llama a `cart_merge_guest_into_account` en vez de fusionar
   en `localStorage`.
5. El checkout sigue enviando `product_id + variant_id + quantity` a
   `prepare_wompi_payment` **sin cambios**: la resolución de precio/stock y la
   autoridad del importe no se tocan.

Fases posteriores (no diseñadas aún): panel Admin "carrito actual", cron
`active → abandoned` sobre carritos reales, "carrito abandonado" basado en
`carts` en lugar de `payment_attempts`, limpieza definitiva de
`converted/merged/abandoned` vencidos.

## Riesgos / decisiones pendientes

- **`guest_token` en claro vs. hash.** La Fase 0 sigue la propuesta original
  (columna `guest_token` con el valor opaco). El precedente del repo para
  tokens (`checkout_recovery_tokens.token_hash`,
  `newsletter_confirmation_tokens`) es guardar `sha256(token)`. Con cookie
  `httpOnly` el valor nunca llega al JS del cliente, pero guardar el hash
  limita el impacto de una filtración de la base. Cambiarlo cuesta ~0
  mientras las tablas estén vacías (Fase 0/1). **Decidir antes de la Fase 1.**
- **`variant_id` / `size` nullable.** El esquema los deja `NULL`-ables por
  flexibilidad; el carrito client-side actual siempre los envía no-nulos. El
  índice `cart_items_unique_line` usa `COALESCE` para que dos líneas con
  `NULL` cuenten como la misma. Si la Fase 1 confirma que nunca serán nulos,
  se pueden endurecer a `NOT NULL` con un `ALTER`.
- **`NULLS NOT DISTINCT` descartado** a favor del índice con `COALESCE`
  (explícito e independiente de la versión de Postgres).
