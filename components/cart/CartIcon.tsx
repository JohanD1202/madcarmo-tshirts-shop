'use client'

import { ShoppingCart } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'

const DEFAULT_CLASSNAME = 'relative hover:bg-gray-200 dark:hover:bg-gray-700 p-2 rounded inline-flex'

type CartIconProps = {
  // Overrides opcionales de tamaño/área táctil — usados por el navbar móvil
  // (ver Header.tsx) para un ícono e insignia más compactos que los de
  // desktop. Ningún otro consumidor los pasa hoy, así que el valor por
  // defecto reproduce EXACTAMENTE el tamaño que ya tenía este componente.
  className?: string
  size?: number
}

export default function CartIcon({ className, size = 26 }: CartIconProps) {
  const { totals, isHydrated } = useCart()
  const { isOpen, open, triggerRef } = useCartDrawer()
  const showBadge = isHydrated && totals.itemCount > 0

  return (
    <button
      type="button"
      ref={triggerRef}
      onClick={open}
      aria-label="Ver carrito de compras"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      className={className ?? DEFAULT_CLASSNAME}
    >
      <ShoppingCart size={size} />
      {showBadge && (
        <span
          className="
            absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1
            flex items-center justify-center
            rounded-full bg-black text-white text-[10px] font-medium leading-none
          "
        >
          {totals.itemCount > 99 ? '99+' : totals.itemCount}
        </span>
      )}
    </button>
  )
}
