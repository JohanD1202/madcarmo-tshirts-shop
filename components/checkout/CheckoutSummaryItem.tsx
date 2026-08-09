import Image from 'next/image'
import type { CartItem } from '@/types/cart'
import VariantDisplay from '@/components/ui/VariantDisplay'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

type CheckoutSummaryItemProps = {
  item: CartItem
}

export default function CheckoutSummaryItem({ item }: CheckoutSummaryItemProps) {
  const subtotal = item.price * item.quantity

  return (
    <div className="flex gap-3 py-4 border-b border-gray-100 dark:border-gray-800 last:border-b-0">
      <div className="relative w-14 h-16 shrink-0 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
        <Image src={item.image} alt={item.name} fill className="object-cover" />
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-black text-white text-[10px] font-medium leading-none">
          {item.quantity}
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.name}</p>
        {item.reference && (
          <p className="mt-0.5">
            <TshirtReferenceBadge reference={item.reference} size="sm" />
          </p>
        )}
        <div className="mt-1">
          <VariantDisplay color={item.color} size={item.size} layout="inline" />
        </div>
      </div>

      <p className="text-sm font-bold shrink-0">${subtotal.toLocaleString('es-CO')}</p>
    </div>
  )
}
