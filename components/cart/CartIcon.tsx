'use client'

import { ShoppingCart } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'

export default function CartIcon() {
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
      className="relative hover:bg-gray-200 dark:hover:bg-gray-700 p-2 rounded inline-flex"
    >
      <ShoppingCart size={26} />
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
