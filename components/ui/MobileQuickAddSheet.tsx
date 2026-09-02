'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import SizeSelector from './SizeSelector'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export type QuickAddSize = { size: string; available: boolean }

type MobileQuickAddSheetProps = {
  open: boolean
  onClose: () => void
  productName: string
  // Tallas a mostrar. Vacío para productos sin selección de talla (Gorras):
  // el sheet solo muestra el botón "AGREGAR AL CARRITO".
  sizes: QuickAddSize[]
  selectedSize: string | null
  onSelectSize: (size: string) => void
  // Debe ejecutar EXACTAMENTE el mismo handleAddToCart de la tarjeta (misma
  // validación de stock, mismas promociones/variantes, mismo addItem, misma
  // apertura del drawer) — este componente nunca agrega al carrito por su
  // cuenta.
  onAddToCart: () => void
  // false => el botón se deshabilita (sin stock comprable / talla agotada).
  canAdd: boolean
  // true => no hay NADA comprable de este producto: se muestra "Agotada".
  soldOut?: boolean
}

// Bottom sheet de "compra rápida" para CELULAR (sm:hidden). Sustituye al
// panel que en escritorio aparece con el hover de la tarjeta: como en táctil
// no hay hover, el usuario abre este sheet desde el botón de carrito de la
// esquina inferior derecha de la tarjeta. NO contiene lógica de carrito
// propia: recibe del card las tallas, la talla seleccionada y el
// handleAddToCart existente, y solo los presenta. Mismo lenguaje visual que
// el resto de modales/drawers de Madcarmo (overlay bg-black/50, panel
// blanco/oscuro redondeado arriba, X en la esquina superior derecha, botón
// negro a todo el ancho abajo). Foco/Escape/scroll-lock igual que CartDrawer.
export default function MobileQuickAddSheet({
  open,
  onClose,
  productName,
  sizes,
  selectedSize,
  onSelectSize,
  onAddToCart,
  canAdd,
  soldOut = false,
}: MobileQuickAddSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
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
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  const availableSizes = sizes.map((s) => s.size)
  const disabledSet = new Set(sizes.filter((s) => !s.available).map((s) => s.size))

  return (
    <div
      className={`sm:hidden fixed inset-0 z-[100] ${open ? '' : 'pointer-events-none'}`}
      aria-hidden={!open}
      // La tarjeta entera es un <Link>: sin esto, cualquier tap dentro del
      // sheet navegaría al detalle del producto.
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Agregar ${productName} al carrito`}
        tabIndex={-1}
        className={`absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white dark:bg-gray-900 shadow-2xl outline-none transition-transform duration-300 ease-out ${
          open ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <p className="text-base font-semibold leading-snug">{productName}</p>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="-mr-1 -mt-1 shrink-0 rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-black dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100 transition"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-5 pb-5">
          {soldOut ? (
            <p className="py-4 text-sm text-gray-500 dark:text-gray-400">Este producto está agotado.</p>
          ) : (
            <>
              {availableSizes.length > 0 && (
                <div className="mb-5">
                  <p className="mb-2 text-center text-sm font-medium text-gray-700 dark:text-gray-300">Talla</p>
                  <SizeSelector
                    sizes={availableSizes}
                    isSelected={(s) => s === selectedSize}
                    onSelect={onSelectSize}
                    isDisabled={(s) => disabledSet.has(s)}
                    className="justify-center"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onAddToCart}
                disabled={!canAdd}
                className="block w-full rounded-full bg-black px-6 py-4 text-center text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-black dark:bg-white dark:text-black dark:hover:bg-gray-200"
              >
                AGREGAR AL CARRITO
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
