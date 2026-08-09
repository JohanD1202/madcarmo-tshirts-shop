import { CreditCard, Plus } from 'lucide-react'

// Solo estructura visual: sin flujo, sin guardado, sin pasarela integrada
// todavía. Nunca debe guardarse un número de tarjeta directamente en
// Supabase — cuando se implemente, será a través de un proveedor de pagos
// (tokenización), no de esta tabla.
export default function PaymentMethodsSection() {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Métodos de pago</h2>

      <div className="border border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-6 flex flex-col items-center text-center gap-3">
        <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
          <CreditCard size={20} className="text-gray-400 dark:text-gray-500" />
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">No tienes tarjetas guardadas.</p>
        <button
          type="button"
          className="flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium bg-black text-white hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          Añadir Tarjeta de Crédito
        </button>
      </div>
    </div>
  )
}
