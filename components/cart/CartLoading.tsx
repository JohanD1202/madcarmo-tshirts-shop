import { ShoppingCart } from 'lucide-react'

// Estado de carga de la hidratación inicial del carrito desde el servidor
// (Fase 2). Evita el flash de "carrito vacío" mientras cart_get() aún no
// respondió — ver contexts/CartContext.tsx (status).
export default function CartLoading() {
  return (
    <div className="flex flex-col items-center justify-center text-center py-24 px-6">
      <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-6 animate-pulse">
        <ShoppingCart size={32} className="text-gray-400 dark:text-gray-500" />
      </div>
      <p className="text-gray-500 dark:text-gray-400">Cargando tu carrito…</p>
    </div>
  )
}
