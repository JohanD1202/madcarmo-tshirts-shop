'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { AdminOrderItemCombo } from '@/types/database'
import ComboComposition from './ComboComposition'

type ComboCompositionToggleProps = {
  combo: AdminOrderItemCombo
  className?: string
}

// Suma de quantity de camisetas + gorras — "número total de artículos que
// contiene el combo", no cantidad de líneas (una línea con quantity:3 cuenta
// como 3, no como 1).
function totalComboItemCount(combo: AdminOrderItemCombo): number {
  const tshirtCount = combo.tshirtItems.reduce((sum, item) => sum + item.quantity, 0)
  const capCount = combo.capItems.reduce((sum, item) => sum + item.quantity, 0)
  return tshirtCount + capCount
}

// Botón "Mostrar/Ocultar X artículos" que expande/colapsa ComboComposition
// — SOLO para el drawer del carrito y el checkout (CartItemRow.tsx /
// CheckoutSummaryItem.tsx). Admin → Pedidos y /rastrear-pedido siguen
// mostrando el desglose siempre abierto, sin este toggle (ver
// OrderItemRow.tsx, que usa ComboComposition directo): ahí es la
// confirmación de un pedido ya hecho, acá es un carrito que el cliente
// todavía está revisando antes de pagar — colapsado por defecto para no
// alargar cada línea.
//
// itemLayout="stacked": nombre/referencia y círculo+color+talla en líneas
// separadas (ver ComboComposition.tsx) — evita que la Talla de una gorra
// quede pegada visualmente al nombre/referencia, que es justo lo que pasaba
// con el layout 'inline' (el de Admin/rastreo) en el ancho más angosto del
// checkout.
//
// tshirtSize NUNCA se pasa acá (a diferencia de OrderItemRow): la talla de
// las camisetas del combo ya se muestra una vez en la línea principal del
// item (VariantDisplay de CartItemRow/CheckoutSummaryItem) — repetirla por
// cada camiseta sería redundante. Las gorras sí muestran su talla universal
// 'U' (ComboComposition ya la fija sola, sin necesitar que se la pasen).
export default function ComboCompositionToggle({ combo, className = '' }: ComboCompositionToggleProps) {
  const [isOpen, setIsOpen] = useState(false)
  const count = totalComboItemCount(combo)

  if (count === 0) return null

  const label = `${isOpen ? 'Ocultar' : 'Mostrar'} ${count} artículo${count === 1 ? '' : 's'}`

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        aria-expanded={isOpen}
        className="relative z-20 flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
      >
        {label}
        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {isOpen && <ComboComposition combo={combo} itemLayout="stacked" className="mt-2" />}
    </div>
  )
}
