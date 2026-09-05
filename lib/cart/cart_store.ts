import type { CartItem } from '@/types/cart'
import { addOrMergeItem, isSameLine, removeCartItem, updateItemQuantity } from './cart_utils'
import { cartItemToGa4Item, pushAddToCart } from '@/lib/analytics/ga4_dataclayer'
import {
  GUEST_IDENTITY,
  getCurrentIdentity,
  isIdentityResolved,
  onIdentityResolved,
  onIdentityChange,
} from '@/lib/auth/client_identity'
import {
  cartGetAction,
  cartAddItemAction,
  cartSetQuantityAction,
  cartRemoveItemAction,
  cartClearAction,
  cartMergeAction,
  type CartActionResult,
} from '@/lib/actions/cart_actions'

// ============================================================
// Store del carrito (Fase 2) — el SERVIDOR es la fuente de verdad.
// ============================================================
// Ya NO se persiste el carrito en localStorage/sessionStorage. El estado
// que ve la UI se hidrata desde cart_get() (vía Server Action) y, tras cada
// mutación, se reemplaza con el carrito que confirma el servidor.
//
// Actualización optimista: cada add/set/remove aplica el cambio en memoria
// de inmediato (reutilizando cart_utils) para que la UI responda al
// instante, y luego reconcilia con la respuesta del servidor — que SIEMPRE
// gana, también en el camino de error (la Server Action devuelve el
// carrito real para poder revertir). Las mutaciones se serializan en una
// cadena para que las respuestas se apliquen en orden y no se pisen.
//
// Identidad: la resuelve el servidor (sesión o cookie HttpOnly mdc_gc). El
// store solo reacciona a las transiciones de identidad (login/logout) que
// publica lib/auth/client_identity.

type Listener = () => void
export type CartStatus = 'idle' | 'loading' | 'ready' | 'error'

const EMPTY_ITEMS: CartItem[] = []

let items: CartItem[] = []
let hydrated = false
let status: CartStatus = 'idle'
let lastError: string | null = null

const listeners = new Set<Listener>()
let chain: Promise<void> = Promise.resolve()
let hydrating: Promise<void> | null = null

function emit(): void {
  listeners.forEach((listener) => listener())
}

function messageFor(code: string): string {
  switch (code) {
    case 'INVALID_QUANTITY':
      return 'Cantidad inválida.'
    case 'PRODUCT_UNAVAILABLE':
      return 'Ese producto ya no está disponible.'
    case 'INVALID_GUEST_TOKEN':
      return 'No se pudo identificar tu carrito. Recarga la página.'
    default:
      return 'No se pudo actualizar el carrito. Intenta de nuevo.'
  }
}

function applyResult(result: CartActionResult): void {
  if (result.items) items = result.items // el servidor SIEMPRE gana cuando hay verdad
  lastError = result.ok ? null : messageFor(result.error)
  status = 'ready'
  emit()
}

// Encola una mutación detrás de las anteriores. La actualización optimista
// ya se hizo síncronamente antes de llamar esto.
//
// `onSettled` (Fase de medición GA4, opcional): se invoca con el resultado
// REAL del servidor para esta mutación en particular — únicamente en la
// rama de éxito de la cadena (nunca en el .catch de fallo inesperado de más
// abajo). Hoy solo lo usa addCartItem, para decidir si dispara add_to_cart
// (ver ese archivo) — setCartItemQuantity/removeCartItemFromStore/
// clearCartStore no lo pasan, así que su comportamiento no cambia en nada.
function enqueue(run: () => Promise<CartActionResult>, onSettled?: (result: CartActionResult) => void): void {
  chain = chain
    .then(async () => {
      const result = await run()
      applyResult(result)
      onSettled?.(result)
      if (!result.ok && result.items == null) {
        // Doble fallo (la mutación falló Y no se pudo releer el carrito
        // para reconciliar): no hay verdad del servidor con la que revertir
        // el optimista -> re-hidratar y converger a lo que diga el servidor.
        await hydrate(false)
      }
    })
    .catch((err) => {
      // Las Server Actions no lanzan; esto solo se alcanza ante un fallo
      // inesperado. Revertir cualquier optimista re-leyendo el servidor.
      console.warn('[cart-store] mutación falló', err)
      lastError = messageFor('CART_OPERATION_FAILED')
      emit()
      void hydrate(false)
    })
}

// showLoading: si mostrar el estado 'loading' (evita flash en refrescos).
// attemptMerge: en la hidratación tras resolver/cambiar la identidad, si
//   ya hay sesión se llama cartMergeAction en vez de cartGetAction. Es un
//   superconjunto seguro: solo fusiona si existe la cookie mdc_gc de un
//   carrito de invitado; si no, equivale a un cart_get de la cuenta. Cubre
//   el caso OAuth (recarga completa: la transición la publica
//   onIdentityResolved, no onIdentityChange, así que el merge del branch de
//   login de abajo no se dispararía).
function hydrate(showLoading: boolean, attemptMerge = false): Promise<void> {
  if (hydrating) return hydrating
  if (showLoading) {
    status = 'loading'
    emit()
  }
  const useMerge = attemptMerge && getCurrentIdentity() !== GUEST_IDENTITY
  hydrating = (async () => {
    let result: CartActionResult
    try {
      result = useMerge ? await cartMergeAction() : await cartGetAction()
    } catch (err) {
      console.warn('[cart-store] hidratación falló', err)
      result = { ok: false, error: 'CART_OPERATION_FAILED', items: null }
    }
    if (result.items) items = result.items
    hydrated = true
    status = result.ok ? 'ready' : 'error'
    lastError = result.ok ? null : messageFor(result.error)
    emit()
  })().finally(() => {
    hydrating = null
  })
  return hydrating
}

let storeInitialized = false

// Arranque del store. Lo dispara CartProvider desde un useEffect de montaje
// (NUNCA como side-effect de módulo). Antes esto corría al importar el
// módulo: si esa importación ocurría durante un render del App Router, el
// primer hydrate() encolaba cartGetAction() y su resolución llamaba emit()
// contra un CartProvider aún sin montar -> "Can't perform a React state
// update on a component that hasn't mounted yet". Movido a un efecto, el
// primer emit() ya ocurre después del commit, con la suscripción de
// useSyncExternalStore activa. Idempotente: Strict Mode monta el provider
// dos veces en dev y esto debe correr una sola.
export function initCartStore(): void {
  if (storeInitialized || typeof window === 'undefined') return
  storeInitialized = true

  // attemptMerge=true: si al resolver la identidad ya hay sesión y quedó
  // una cookie mdc_gc de invitado (p.ej. login por OAuth con recarga
  // completa), se fusiona el carrito de invitado en el de la cuenta.
  if (isIdentityResolved()) {
    void hydrate(true, true)
  } else {
    onIdentityResolved(() => void hydrate(true, true))
  }

  onIdentityChange((next, previous) => {
    if (previous === GUEST_IDENTITY && next !== GUEST_IDENTITY) {
      // Login: merge server-side invitado -> cuenta; el resultado ES el
      // carrito de la cuenta (idempotente: reintentos -> noop).
      status = 'loading'
      emit()
      chain = chain
        .then(async () => {
          const result = await cartMergeAction()
          if (result.items) items = result.items
          hydrated = true
          status = result.ok ? 'ready' : 'error'
          lastError = result.ok ? null : messageFor(result.error)
          emit()
        })
        .catch(() => {
          hydrated = false
          void hydrate(true)
        })
    } else {
      // Logout o cambio de cuenta: re-hidratar con la nueva identidad.
      // Nunca se mezcla el carrito de la cuenta con el de invitado salvo
      // por el merge explícito. attemptMerge=true es inocuo: solo aplica si
      // la nueva identidad es una cuenta Y hay cookie mdc_gc; en un logout
      // (identidad = invitado) se ignora y se hace un cart_get normal.
      hydrated = false
      items = EMPTY_ITEMS
      void hydrate(true, true)
    }
  })
}

// ---------------- API pública (firmas estables desde Fase 1) ----------------

export function subscribeCartStore(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getCartItemsSnapshot(): CartItem[] {
  return items
}

export function getServerCartItemsSnapshot(): CartItem[] {
  return EMPTY_ITEMS
}

export function getCartHydratedSnapshot(): boolean {
  return hydrated
}

export function getServerCartHydratedSnapshot(): boolean {
  return false
}

export function getCartStatusSnapshot(): CartStatus {
  return status
}

export function getServerCartStatusSnapshot(): CartStatus {
  return 'idle'
}

export function getCartErrorSnapshot(): string | null {
  return lastError
}

export function getServerCartErrorSnapshot(): string | null {
  return null
}

// `options.track` (Fase de medición GA4, default true): si dispara
// add_to_cart. En false SOLO para app/carrito/recuperar/[token]/RecoverCartClient.tsx,
// que reconstruye un carrito ya existente desde un snapshot guardado — eso
// NO es una acción nueva del comprador, así que no debe generar el evento
// (ver ese archivo). Los demás 9 call-sites (paneles de producto, quick-add
// de las grillas) no pasan `options` y quedan exactamente igual que antes.
export function addCartItem(item: CartItem, options?: { track?: boolean }): void {
  const track = options?.track ?? true

  // Cantidad de ESTA línea antes del optimista — para poder calcular, tras
  // la confirmación del servidor, cuánto se agregó REALMENTE (el servidor
  // puede clampar por stock: pedir +3 y que solo se confirmen +2).
  const previousQuantity =
    items.find((i) => isSameLine(i, item.productType, item.productId, item.variantId, item.size))?.quantity ?? 0

  items = addOrMergeItem(items, item) // optimista — SIN CAMBIOS de comportamiento
  emit()

  enqueue(
    () =>
      cartAddItemAction({
        productType: item.productType,
        productId: item.productId,
        variantId: item.variantId,
        size: item.size ?? null,
        quantity: item.quantity,
        maxQuantity: typeof item.stock === 'number' ? item.stock : null,
      }),
    track
      ? (result) => {
          // Solo se cuenta add_to_cart si el servidor CONFIRMÓ la mutación
          // (nunca en el optimista, nunca si la rechazó — ver requisito
          // "evitar compras/eventos duplicados / valores incorrectos").
          if (!result.ok || !result.items) return

          const confirmedLine = result.items.find((i) =>
            isSameLine(i, item.productType, item.productId, item.variantId, item.size)
          )
          const addedQuantity = confirmedLine ? Math.max(confirmedLine.quantity - previousQuantity, 0) : 0
          if (addedQuantity > 0) pushAddToCart(cartItemToGa4Item(item, addedQuantity))
        }
      : undefined
  )
}

export function setCartItemQuantity(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size'],
  quantity: number
): void {
  items = updateItemQuantity(items, productType, productId, variantId, size, quantity)
  emit()
  // Refleja el RESULTADO local ya clampeado (0 = línea eliminada), no la
  // cantidad pedida.
  const line = items.find(
    (i) => i.productType === productType && i.productId === productId && i.variantId === variantId && i.size === size
  )
  enqueue(() =>
    cartSetQuantityAction({
      productType,
      productId,
      variantId,
      size: size ?? null,
      quantity: line ? line.quantity : 0,
      maxQuantity: null,
    })
  )
}

export function removeCartItemFromStore(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): void {
  items = removeCartItem(items, productType, productId, variantId, size)
  emit()
  enqueue(() => cartRemoveItemAction({ productType, productId, variantId, size: size ?? null }))
}

export function clearCartStore(): void {
  items = EMPTY_ITEMS
  emit()
  enqueue(() => cartClearAction())
}

// Fase 2: "refrescar" el carrito = re-leerlo del servidor (el
// enriquecimiento ya resuelve precio y stock actuales). Reemplaza al viejo
// refreshCartItemsStock local. Espera a que terminen las mutaciones en
// curso y no muestra el estado "loading" (evita un flash en /carrito y en
// el checkout, que lo llaman al montar / tras un fallo de reserva).
export async function refreshCartFromServer(): Promise<void> {
  await chain
  await hydrate(false)
}
