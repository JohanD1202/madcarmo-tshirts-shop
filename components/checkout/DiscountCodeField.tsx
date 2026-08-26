'use client'

import type { DiscountCodeState } from '@/hooks/useDiscountCode'

type DiscountCodeFieldProps = {
  state: DiscountCodeState
  email: string
}

// Reutilizado en los 4 pasos del checkout: vive dentro de CheckoutTotals
// (ver ese componente), que a su vez se renderiza en CheckoutSummaryStep
// (paso 1) y en OrderSummarySidebar (sidebar desktop + acordeón mobile,
// visibles en los 4 pasos) — una sola instancia de estado
// (useDiscountCode, en app/carrito/page.tsx) baja como props controladas
// a todas, así que dos renders simultáneos del mismo checkout siempre
// muestran el mismo cupón aplicado (o el mismo error), nunca estados
// independientes.
export default function DiscountCodeField({ state, email }: DiscountCodeFieldProps) {
  const { input, status, errorMessage, applied, setInput, apply, remove } = state

  if (applied) {
    return (
      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-gray-600 dark:text-gray-400">
            Cupón aplicado: <span className="font-semibold text-black dark:text-white">{applied.code}</span>
          </span>
          <button
            type="button"
            onClick={remove}
            className="shrink-0 text-xs underline text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-white"
          >
            Quitar cupón
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800 text-sm">
      <label htmlFor="discount-code-input" className="block text-gray-600 dark:text-gray-400 mb-2">
        Usar cupón de descuento
      </label>
      <div className="flex gap-2">
        <input
          id="discount-code-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              apply(email)
            }
          }}
          placeholder="Código"
          aria-label="Código de descuento"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="flex-1 min-w-0 rounded-full border border-gray-300 bg-white text-black placeholder-gray-500 px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-black/60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:focus:ring-white/60"
        />
        <button
          type="button"
          onClick={() => apply(email)}
          disabled={status === 'applying'}
          className="shrink-0 rounded-full bg-black text-white font-semibold px-5 py-2 text-sm hover:bg-gray-800 transition disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-gray-200"
        >
          {status === 'applying' ? 'APLICANDO...' : 'APLICAR'}
        </button>
      </div>
      {errorMessage && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{errorMessage}</p>}
    </div>
  )
}
