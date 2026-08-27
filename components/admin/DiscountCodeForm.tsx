'use client'

import { useState, useTransition } from 'react'
import FormAlert from './FormAlert'
import type { AdminDiscountCode } from '@/types/database'
import { createDiscountCodeAction, updateDiscountCodeAction } from '@/lib/actions/admin_discount_codes_actions'

// Formulario de crear/editar cupón (requisitos 7, 8, 10). Vive DENTRO de
// DiscountCodesModal (reemplaza la lista mientras se crea/edita), mismo
// patrón que PromotionList <-> PromotionForm. Mismo motor de envío que
// NewsletterDiscountModal (useTransition + FormData + FormAlert): ningún
// componente ni lenguaje visual nuevo.
//
// Validación de cliente = solo UX (requisito 7: "No confiar en la
// validación del cliente"): el input de código fuerza mayúsculas/números al
// teclear/pegar, pero quien de verdad decide es el Server Action
// (create/updateDiscountCodeAction) y, tras él, el servicio y la base de
// datos. Si el servidor devuelve un error (código duplicado, formato
// inválido, rango), el formulario NO se cierra y muestra el error real.

type DiscountCodeFormProps = {
  mode: 'create' | 'edit'
  code?: AdminDiscountCode
  onCancel: () => void
  onSaved: () => void
}

function sanitizeCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export default function DiscountCodeForm({ mode, code, onCancel, onSaved }: DiscountCodeFormProps) {
  const [codeValue, setCodeValue] = useState(code?.code ?? '')
  const [percentage, setPercentage] = useState(code ? String(code.discount_value) : '')
  const [error, setError] = useState<string | undefined>()
  const [isPending, startTransition] = useTransition()

  function handleSave() {
    if (isPending) return

    const trimmedCode = codeValue.trim()
    if (!trimmedCode) {
      setError('El código es obligatorio.')
      return
    }
    if (!/^[A-Z0-9]+$/.test(trimmedCode)) {
      setError('El código solo puede contener letras mayúsculas y números, sin espacios ni símbolos.')
      return
    }
    const trimmedPercentage = percentage.trim()
    if (!trimmedPercentage || !/^\d+$/.test(trimmedPercentage)) {
      setError('El descuento debe ser un número entero, sin decimales ni signos.')
      return
    }
    const value = Number(trimmedPercentage)
    if (value < 1 || value > 100) {
      setError('El descuento debe estar entre 1% y 100%.')
      return
    }

    setError(undefined)
    const formData = new FormData()
    if (mode === 'edit' && code) formData.set('id', code.id)
    formData.set('code', trimmedCode)
    formData.set('discount_percentage', trimmedPercentage)

    startTransition(async () => {
      const result = mode === 'create'
        ? await createDiscountCodeAction({}, formData)
        : await updateDiscountCodeAction({}, formData)

      if (result.error) {
        setError(result.error)
        return
      }
      onSaved()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <FormAlert error={error} />

      <div>
        <label htmlFor="discount-code-code" className="block text-sm font-medium mb-2">
          Código
        </label>
        <input
          id="discount-code-code"
          type="text"
          value={codeValue}
          onChange={(e) => {
            setCodeValue(sanitizeCodeInput(e.target.value))
            setError(undefined)
          }}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="Ej: MADCARMO10"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm tracking-wide"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          Solo letras mayúsculas y números. Sin espacios ni símbolos.
        </p>
      </div>

      <div>
        <label htmlFor="discount-code-percentage" className="block text-sm font-medium mb-2">
          Descuento (%)
        </label>
        <div className="relative">
          <input
            id="discount-code-percentage"
            type="number"
            value={percentage}
            onChange={(e) => {
              setPercentage(e.target.value)
              setError(undefined)
            }}
            onWheel={(e) => e.currentTarget.blur()}
            min={1}
            max={100}
            step={1}
            placeholder="Ej: 10"
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-4 pr-10 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-gray-400 dark:text-gray-500">%</span>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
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
      </div>
    </div>
  )
}
