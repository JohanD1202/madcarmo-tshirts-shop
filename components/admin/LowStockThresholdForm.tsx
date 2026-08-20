'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { setLowStockThresholdAction } from '@/lib/actions/admin_stock_actions'
import { useToast } from '@/contexts/ToastContext'

type LowStockThresholdFormProps = {
  initialThreshold: number
}

// Configuración "sencilla y segura" pedida en la especificación (sección
// 1/7): un único número, editado inline, sin modal ni pantalla aparte.
// setLowStockThresholdAction ya valida sesión de administrador (dos veces:
// requireAdmin() y, adentro, is_admin() en la propia RPC) — este
// componente no repite ninguna de esas reglas, solo la UI.
export default function LowStockThresholdForm({ initialThreshold }: LowStockThresholdFormProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState(String(initialThreshold))
  const [isPending, startTransition] = useTransition()

  const parsed = value.trim() === '' ? null : Number(value)
  const isValid = parsed !== null && Number.isInteger(parsed) && parsed >= 0
  const isDirty = isValid && parsed !== initialThreshold

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!isValid || !isDirty) return

    startTransition(async () => {
      const result = await setLowStockThresholdAction(parsed!)

      if (result.error) {
        showToast(result.error, 'error')
        return
      }

      showToast('Umbral de últimas unidades actualizado')
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex items-center gap-3 flex-wrap">
      <label htmlFor="low-stock-threshold" className="text-sm text-gray-600 dark:text-gray-400 shrink-0">
        Mostrar &quot;Últimas unidades&quot; cuando el disponible sea menor a
      </label>
      <input
        id="low-stock-threshold"
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-20 border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      />
      <button
        type="submit"
        disabled={!isValid || !isDirty || isPending}
        className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
      >
        {isPending && <Loader2 size={14} className="animate-spin" />}
        Guardar
      </button>
    </form>
  )
}
