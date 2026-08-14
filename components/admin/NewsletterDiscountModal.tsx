'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Modal from './Modal'
import FormAlert from './FormAlert'
import { updateNewsletterDiscountAction } from '@/lib/actions/admin_promotions_actions'

type NewsletterDiscountModalProps = {
  currentPercentage: number
  onClose: () => void
}

// Admin -> Promociones -> Newsletter (ver requisitos 6-11 de la tarea):
// mismo cascarón (Modal) y mismo patrón de envío (useTransition +
// FormData manual + FormAlert) que PromotionForm/BulkTshirtPriceModal —
// ningún componente ni lenguaje visual nuevo. `currentPercentage` viene
// resuelto server-side en app/admin/promociones/page.tsx (lectura real de
// newsletter_settings, nunca un valor cacheado en el cliente), así que el
// input siempre arranca mostrando el valor realmente guardado.
export default function NewsletterDiscountModal({ currentPercentage, onClose }: NewsletterDiscountModalProps) {
  const router = useRouter()
  const [percentage, setPercentage] = useState(String(currentPercentage))
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSave() {
    if (isPending) return // evita doble click mientras ya hay un guardado en curso

    const trimmed = percentage.trim()
    if (!trimmed || !/^\d+$/.test(trimmed)) {
      setState({ error: 'El porcentaje debe ser un número entero, sin decimales ni signos' })
      return
    }

    const value = Number(trimmed)
    if (value < 1 || value > 100) {
      setState({ error: 'El porcentaje debe estar entre 1% y 100%' })
      return
    }

    setState({})
    const formData = new FormData()
    formData.set('discount_percentage', trimmed)

    startTransition(async () => {
      const result = await updateNewsletterDiscountAction({}, formData)
      setState(result)
      if (!result.error) {
        router.refresh()
        onClose()
      }
    })
  }

  return (
    <Modal
      open
      title="Newsletter"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-40"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-40"
          >
            {isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <FormAlert error={state.error} success={state.success} />

      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        Descuento actual: <span className="font-semibold text-black dark:text-gray-100">{currentPercentage}%</span>
      </p>

      <label className="block text-sm font-medium mb-2">Descuento del Newsletter</label>
      <div className="relative">
        <input
          type="number"
          value={percentage}
          onChange={(e) => setPercentage(e.target.value)}
          onWheel={(e) => e.currentTarget.blur()}
          min={1}
          max={100}
          step={1}
          placeholder="Ej: 20"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-4 pr-10 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-gray-400 dark:text-gray-500">%</span>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
        Se aplica automáticamente a la primera compra pagada de cualquier suscriptor con Newsletter confirmado y activo. No se acumula con otros descuentos ya activos sobre el mismo producto.
      </p>
    </Modal>
  )
}
