import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'

type EmptyCartProps = {
  onLinkClick?: () => void
}

export default function EmptyCart({ onLinkClick }: EmptyCartProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-24 px-6">
      <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-6">
        <ShoppingCart size={32} className="text-gray-400 dark:text-gray-500" />
      </div>

      <h2 className="text-xl font-semibold mb-2">Tu carrito está vacío</h2>
      <p className="text-gray-500 dark:text-gray-400 mb-8 max-w-sm">
        Aún no has agregado camisetas. Explora el catálogo y encuentra tu próxima favorita.
      </p>

      <Link
        href="/"
        onClick={onLinkClick}
        className="bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        Seguir comprando
      </Link>
    </div>
  )
}
