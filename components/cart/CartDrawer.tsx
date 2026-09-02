'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { CartItem } from '@/types/cart'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import CartItemRow from './CartItemRow'
import EmptyCart from './EmptyCart'
import CartLoading from './CartLoading'
import FreeShippingProgress from './FreeShippingProgress'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const REMOVE_ANIMATION_MS = 200

function lineKey(productType: CartItem['productType'], productId: string, variantId: string, size: CartItem['size']): string {
  return `${productType}-${productId}-${variantId}-${size}`
}

export default function CartDrawer() {
  const { items, totals, isHydrated, setQuantity, removeItem, refreshStock } = useCart()
  const { isOpen, close } = useCartDrawer()
  const panelRef = useRef<HTMLDivElement>(null)
  const [leavingKeys, setLeavingKeys] = useState<Set<string>>(new Set())

  // Corrección "límite de cantidad de gorras" (Fase 4A): además del
  // refresco automático al montar CartProvider (una vez por carga de la
  // app), se vuelve a consultar disponibilidad real cada vez que se ABRE
  // el drawer — así una compra de otro cliente mientras el usuario seguía
  // navegando por la tienda queda reflejada antes de que intente ajustar
  // cantidades o ir al checkout.
  useEffect(() => {
    if (isOpen) refreshStock()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe correr cuando isOpen cambia a true, refreshStock es estable (useCallback en CartContext).
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        close()
        return
      }

      if (event.key !== 'Tab' || !panel) return

      const focusableItems = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (focusableItems.length === 0) return

      const first = focusableItems[0]
      const last = focusableItems[focusableItems.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, close])

  useEffect(() => {
    if (!isOpen) return

    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [isOpen])

  function handleRemove(productType: CartItem['productType'], productId: string, variantId: string, size: CartItem['size']) {
    const key = lineKey(productType, productId, variantId, size)
    setLeavingKeys((prev) => new Set(prev).add(key))
    window.setTimeout(() => {
      removeItem(productType, productId, variantId, size)
      setLeavingKeys((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }, REMOVE_ANIMATION_MS)
  }

  return (
    <div
      className={`fixed inset-0 z-[110] ${isOpen ? '' : 'pointer-events-none'}`}
      aria-hidden={!isOpen}
    >
      <div
        onClick={close}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        tabIndex={-1}
        className={`absolute right-0 top-0 h-full w-4/5 max-w-md sm:w-full bg-white dark:bg-gray-900 shadow-2xl flex flex-col transition-transform duration-300 ease-out outline-none ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4 sm:px-6 sm:py-5 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h2 id="cart-drawer-title" className="text-lg font-semibold">
              Tu carrito
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {totals.itemCount} {totals.itemCount === 1 ? 'producto' : 'productos'}
            </p>
          </div>

          <button
            type="button"
            aria-label="Cerrar carrito"
            onClick={close}
            className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <X size={22} />
          </button>
        </div>

        {!isHydrated ? (
          <div className="flex-1 overflow-y-auto">
            <CartLoading />
          </div>
        ) : items.length === 0 ? (
          <div className="flex-1 overflow-y-auto">
            <EmptyCart onLinkClick={close} />
          </div>
        ) : (
          <>
            {/* Contador de envío gratis — arriba del primer producto.
                Deriva de totals (subtotal + freeShipping), así que se
                actualiza solo al agregar/quitar/cambiar cantidades o
                descuentos. */}
            <FreeShippingProgress subtotal={totals.subtotal} freeShipping={totals.freeShipping} />

            <div className="flex-1 overflow-y-auto px-4 sm:px-6">
              {items.map((item) => {
                const key = lineKey(item.productType, item.productId, item.variantId, item.size)
                const isLeaving = leavingKeys.has(key)

                return (
                  <div
                    key={key}
                    className={`overflow-hidden transition-all duration-200 ease-in animate-[cart-drawer-item-in_250ms_ease-out] ${
                      isLeaving ? 'opacity-0 max-h-0' : 'opacity-100 max-h-[400px]'
                    }`}
                  >
                    <CartItemRow
                      item={item}
                      onChangeQuantity={(quantity) => setQuantity(item.productType, item.productId, item.variantId, item.size, quantity)}
                      onRemove={() => handleRemove(item.productType, item.productId, item.variantId, item.size)}
                      onNavigate={close}
                    />
                  </div>
                )
              })}
            </div>

            <div className="border-t border-gray-100 dark:border-gray-800 px-6 py-6 shrink-0">
              <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-400 mb-2">
                <span>Precio original</span>
                <span className="font-bold">${totals.originalSubtotal.toLocaleString('es-CO')}</span>
              </div>

              {totals.discount > 0 && (
                <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-400 mb-2">
                  <span>Descuentos</span>
                  <span className="text-red-600 font-bold">
                    -${totals.discount.toLocaleString('es-CO')}
                  </span>
                </div>
              )}

              {/* Estado del envío — debajo de "Descuentos", encima de "Total".
                  El drawer todavía no conoce la ciudad de entrega (se elige en
                  el checkout), así que solo puede afirmar "gratis" cuando ya lo
                  determinó la única fuente de verdad: computeCartTotals.freeShipping
                  (promoción de envío gratis vigente o subtotal ≥ umbral, ver
                  cart_utils.ts) — mismo criterio que resolveShipping usa en el
                  checkout para los motivos que no dependen de la ciudad. En
                  cualquier otro caso queda "Por calcular": no se inventa $0 ni
                  se suma nada al total (sigue siendo totals.total = subtotal). */}
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="text-gray-600 dark:text-gray-400">Envío</span>
                {totals.freeShipping ? (
                  <span className="uppercase text-red-600 font-semibold">Envío gratis</span>
                ) : (
                  <span className="text-gray-600 dark:text-gray-400">Por calcular</span>
                )}
              </div>

              <div className="flex items-center justify-between text-base font-bold border-t border-gray-200 dark:border-gray-800 mt-4 pt-4 mb-6">
                <span>Total</span>
                <span>${totals.total.toLocaleString('es-CO')}</span>
              </div>

              <Link
                href="/carrito"
                onClick={close}
                className="block w-full text-center bg-black text-white py-4 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
              >
                FINALIZAR COMPRA
              </Link>

              <button
                type="button"
                onClick={close}
                className="block w-full text-center text-sm text-gray-500 dark:text-gray-400 mt-4 hover:text-black dark:hover:text-gray-100 transition"
              >
                Seguir comprando
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
