'use client'

import Link from 'next/link'
import { useCart } from '@/contexts/CartContext'
import CartItemRow from '@/components/cart/CartItemRow'
import EmptyCart from '@/components/cart/EmptyCart'

export default function CarritoPage() {
  const { items, totals, isHydrated, setQuantity, removeItem } = useCart()

  if (isHydrated && items.length === 0) {
    return <EmptyCart />
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-10">Tu carrito</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
        <div className="md:col-span-2">
          {items.map((item) => (
            <CartItemRow
              key={`${item.tshirtId}-${item.variantId}`}
              item={item}
              onChangeQuantity={(quantity) => setQuantity(item.tshirtId, item.variantId, quantity)}
              onRemove={() => removeItem(item.tshirtId, item.variantId)}
            />
          ))}
        </div>

        <div className="md:col-span-1">
          <div className="bg-gray-50 rounded-2xl p-6 sticky top-6">
            <h2 className="font-semibold mb-4">Resumen</h2>

            <div className="flex items-center justify-between text-sm text-gray-600 mb-2">
              <span>Subtotal</span>
              <span>${totals.subtotal.toLocaleString('es-CO')}</span>
            </div>

            <div className="flex items-center justify-between text-base font-medium border-t border-gray-200 mt-4 pt-4">
              <span>Total</span>
              <span>${totals.total.toLocaleString('es-CO')}</span>
            </div>

            <button
              type="button"
              disabled={items.length === 0}
              className="w-full mt-6 bg-black text-white py-4 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition disabled:opacity-40 disabled:hover:bg-black"
            >
              CONTINUAR COMPRA
            </button>

            <Link
              href="/"
              className="block text-center text-sm text-gray-500 mt-4 hover:text-black transition"
            >
              Seguir comprando
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
