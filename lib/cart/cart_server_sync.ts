'use client'

import type { CartItem } from '@/types/cart'
import type { CartSyncAddInput, CartSyncSetQuantityInput } from '@/lib/actions/cart_actions'

// ============================================================
// Doble escritura best-effort al servidor (Fase 1).
// ============================================================
// La fuente de verdad de la aplicación sigue siendo
// localStorage/sessionStorage (ver lib/cart/cart_store.ts). Este módulo
// SOLO refleja, de forma asíncrona y tolerante a fallos, cada mutación
// local hacia public.carts / public.cart_items vía las Server Actions de
// lib/actions/cart_actions.ts.
//
// Garantías:
//   * La UI nunca se bloquea: encolar es síncrono y no lanza.
//   * Si el servidor falla, el carrito local NO se altera; el error solo
//     se registra en desarrollo (console.warn). En producción es silencioso
//     — un espejo caído no es un problema para el usuario en Fase 1.
//   * Debounce (400 ms) + coalescing: una ráfaga de +/- en la misma línea
//     colapsa en una sola llamada; los "add" consecutivos de una misma
//     línea se suman; "clear" descarta todo lo pendiente.
//
// La identidad (usuario autenticado o token de invitado) la resuelve
// SIEMPRE el servidor (sesión real + cookie HttpOnly). Este módulo nunca
// la envía: solo manda datos de línea.

type LineKey = {
  productType: CartItem['productType']
  productId: string
  variantId: string | null
  size: string | null
}

type QueuedOp =
  | { kind: 'add'; key: string; input: CartSyncAddInput }
  | { kind: 'set'; key: string; input: CartSyncSetQuantityInput }
  | { kind: 'remove'; key: string; input: LineKey }
  | { kind: 'clear' }

const DEBOUNCE_MS = 400

let queue: QueuedOp[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let inFlight: Promise<void> | null = null
let enabled = true
// Mientras se ejecuta el merge invitado->cuenta al iniciar sesión, se
// suspende el vaciado automático de la cola: las ops pendientes deben
// aplicarse DESPUÉS del merge (ver syncMergeGuestIntoAccount).
let mergeInProgress = false

function isBrowser(): boolean {
  return typeof window !== 'undefined'
}

function devWarn(...args: unknown[]): void {
  if (process.env.NODE_ENV === 'development') {
    console.warn('[cart-sync]', ...args)
  }
}

function lineKey(k: LineKey): string {
  return `${k.productType}::${k.productId}::${k.variantId ?? ''}::${k.size ?? ''}`
}

function scheduleFlush(): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void flush()
  }, DEBOUNCE_MS)
}

async function flush(): Promise<void> {
  if (mergeInProgress) return
  if (inFlight) return
  if (queue.length === 0) return

  const batch = queue
  queue = []

  inFlight = (async () => {
    let actions: typeof import('@/lib/actions/cart_actions')
    try {
      actions = await import('@/lib/actions/cart_actions')
    } catch (err) {
      devWarn('no se pudo cargar cart_actions', err)
      return
    }

    for (const op of batch) {
      try {
        if (op.kind === 'add') await actions.cartSyncAddItemAction(op.input)
        else if (op.kind === 'set') await actions.cartSyncSetQuantityAction(op.input)
        else if (op.kind === 'remove') await actions.cartSyncRemoveItemAction(op.input)
        else await actions.cartSyncClearAction()
      } catch (err) {
        devWarn(`op ${op.kind} falló`, err)
      }
    }
  })().finally(() => {
    inFlight = null
    if (queue.length > 0) scheduleFlush()
  })

  return inFlight
}

function enqueue(op: QueuedOp): void {
  if (!enabled || !isBrowser()) return

  if (op.kind === 'clear') {
    // Descarta todo lo pendiente: el carrito quedará vacío en el servidor.
    queue = [{ kind: 'clear' }]
  } else if (op.kind === 'add') {
    const last = queue[queue.length - 1]
    if (last && last.kind === 'add' && last.key === op.key) {
      // "add" consecutivos de la misma línea se suman (asociativo).
      last.input = { ...op.input, quantity: last.input.quantity + op.input.quantity }
    } else {
      queue.push(op)
    }
  } else if (op.kind === 'set') {
    // Solo importa el último "set" de una línea (ráfaga de +/-).
    queue = queue.filter((q) => !(q.kind === 'set' && q.key === op.key))
    queue.push(op)
  } else {
    // remove: descarta add/set/remove pendientes de la misma línea.
    queue = queue.filter((q) => q.kind === 'clear' || !('key' in q) || q.key !== op.key)
    queue.push(op)
  }

  scheduleFlush()
}

// ---------------- API pública (la usa lib/cart/cart_store.ts) ----------------

export function queueCartAdd(item: CartItem): void {
  enqueue({
    kind: 'add',
    key: lineKey(item),
    input: {
      productType: item.productType,
      productId: item.productId,
      variantId: item.variantId ?? null,
      size: item.size ?? null,
      quantity: item.quantity,
      maxQuantity: typeof item.stock === 'number' ? item.stock : null,
    },
  })
}

export function queueCartSetQuantity(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size'],
  resolvedQuantity: number
): void {
  const key = lineKey({ productType, productId, variantId, size })
  enqueue({
    kind: 'set',
    key,
    input: { productType, productId, variantId, size, quantity: resolvedQuantity, maxQuantity: null },
  })
}

export function queueCartRemove(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): void {
  const line: LineKey = { productType, productId, variantId, size }
  enqueue({ kind: 'remove', key: lineKey(line), input: line })
}

export function queueCartClear(): void {
  enqueue({ kind: 'clear' })
}

export function setCartSyncEnabled(next: boolean): void {
  enabled = next
}

// Vacía la cola pendiente inmediatamente y espera a que termine (en vez de
// esperar el debounce). Lo usa syncMergeGuestIntoAccount tras el merge, y
// está disponible para cualquier otro punto que necesite forzar el envío.
// Bucle acotado por si algo sigue encolando mientras drena.
export async function flushCartSyncNow(): Promise<void> {
  if (!isBrowser()) return
  for (let i = 0; i < 5 && (queue.length > 0 || inFlight); i++) {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (inFlight) {
      await inFlight
      continue
    }
    await flush()
    if (inFlight) await inFlight
  }
}

// Transición invitado -> autenticado.
//
// Orden IMPORTANTE (merge primero, pendientes después):
//   1. Se suspende el vaciado automático y se espera a que termine
//      cualquier flush que YA estuviera en curso (sus ops resolvieron como
//      invitado y fueron al carrito de invitado -> el merge las recoge).
//   2. cart_merge_guest_into_account: sube el carrito de invitado (lo
//      sincronizado antes del login) al de la cuenta.
//   3. Recién entonces se vacían las ops que quedaron pendientes. Ahora
//      resuelven como usuario autenticado y aplican sobre líneas que el
//      merge ya creó en el carrito de la cuenta — en vez de perderse (un
//      `set`/`remove` pendiente contra un carrito de cuenta que todavía no
//      tenía esa línea era un no-op y dejaba el espejo desincronizado).
// Todo best-effort: si algo falla, el carrito local no se altera.
export async function syncMergeGuestIntoAccount(): Promise<void> {
  if (!isBrowser()) return

  mergeInProgress = true
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  try {
    if (inFlight) await inFlight
    const actions = await import('@/lib/actions/cart_actions')
    await actions.cartMergeGuestIntoAccountAction()
  } catch (err) {
    devWarn('merge falló', err)
  } finally {
    mergeInProgress = false
  }

  await flushCartSyncNow()
}

// Solo para tests: reinicia el estado del módulo.
export function __resetCartSyncForTests(): void {
  if (timer) clearTimeout(timer)
  timer = null
  queue = []
  inFlight = null
  enabled = true
  mergeInProgress = false
}
