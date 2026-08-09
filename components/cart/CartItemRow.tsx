'use client'

import Image from 'next/image'
import { Minus, Plus, Trash2 } from 'lucide-react'
import type { CartItem } from '@/types/cart'
import VariantDisplay from '@/components/ui/VariantDisplay'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

type CartItemRowProps = {
  item: CartItem
  onChangeQuantity: (quantity: number) => void
  onRemove: () => void
}

export default function CartItemRow({ item, onChangeQuantity, onRemove }: CartItemRowProps) {
  const subtotal = item.price * item.quantity

  return (
    <div className="flex gap-4 py-6 border-b border-gray-100 dark:border-gray-800">
      <div className="relative w-24 h-28 shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800">
        <Image src={item.image} alt={item.name} fill className="object-cover" />
      </div>

      <div className="flex-1 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-medium">{item.name}</h3>
            {item.reference && (
              <p className="mt-0.5">
                <TshirtReferenceBadge reference={item.reference} size="sm" />
              </p>
            )}
            <div className="mt-1.5">
              <VariantDisplay color={item.color} size={item.size} displaySize="md" layout="inline" />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              <span className="font-bold text-gray-700 dark:text-gray-200">${item.price.toLocaleString('es-CO')}</span> c/u
            </p>
          </div>

          <button
            type="button"
            aria-label="Eliminar producto"
            onClick={onRemove}
            className="text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition shrink-0"
          >
            <Trash2 size={18} />
          </button>
        </div>

        <div className="flex items-center justify-between mt-4">
          <div className="inline-flex items-center border border-gray-300 dark:border-gray-700 rounded-full overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeQuantity(item.quantity - 1)}
              disabled={item.quantity <= 1}
              aria-label="Disminuir cantidad"
              className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
            >
              <Minus size={14} />
            </button>
            <span className="w-10 text-center text-sm">{item.quantity}</span>
            <button
              type="button"
              onClick={() => onChangeQuantity(item.quantity + 1)}
              disabled={item.quantity >= item.stock}
              aria-label="Aumentar cantidad"
              className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
            >
              <Plus size={14} />
            </button>
          </div>

          <p className="font-bold">${subtotal.toLocaleString('es-CO')}</p>
        </div>
      </div>
    </div>
  )
}
