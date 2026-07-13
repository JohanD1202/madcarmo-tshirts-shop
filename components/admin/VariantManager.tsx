'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import {
  addVariantAction,
  toggleVariantAvailabilityAction,
  deleteVariantAction,
} from '@/lib/actions/admin_tshirts_actions'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

const OTHER_COLOR = '__other__'

type VariantManagerProps = {
  tshirtId: string
  variants: TshirtVariant[]
}

export default function VariantManager({ tshirtId, variants }: VariantManagerProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [color, setColor] = useState('')
  const [customColor, setCustomColor] = useState('')
  const [size, setSize] = useState('')
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const sorted = [...variants].sort((a, b) => {
    if (a.color !== b.color) return a.color.localeCompare(b.color)
    return SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size)
  })

  function resetForm() {
    setColor('')
    setCustomColor('')
    setSize('')
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const finalColor = (color === OTHER_COLOR ? customColor : color).trim()

    if (!finalColor) return setState({ error: 'Selecciona o escribe un color' })
    if (!size) return setState({ error: 'Selecciona una talla' })

    const isDuplicate = variants.some(
      (variant) => variant.color.trim().toLowerCase() === finalColor.toLowerCase() && variant.size === size
    )
    if (isDuplicate) return setState({ error: 'Ya existe una variante con ese color y talla' })

    const formData = new FormData()
    formData.set('tshirtId', tshirtId)
    formData.set('color', finalColor)
    formData.set('size', size)

    startTransition(async () => {
      const result = await addVariantAction({}, formData)
      setState(result)
      if (!result.error) {
        resetForm()
        setShowAddForm(false)
        router.refresh()
      }
    })
  }

  function handleToggle(variant: TshirtVariant) {
    setPendingId(variant.id)
    startTransition(async () => {
      const result = await toggleVariantAvailabilityAction(variant.id, tshirtId, !variant.available)
      setPendingId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  function handleDelete(variantId: string) {
    setPendingId(variantId)
    startTransition(async () => {
      const result = await deleteVariantAction(variantId, tshirtId)
      setPendingId(null)
      setConfirmDeleteId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold">Variantes</h2>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="flex items-center gap-1 text-sm border rounded-lg px-3 py-2 hover:border-black transition"
        >
          <Plus size={14} /> Agregar variante
        </button>
      </div>

      <FormAlert error={state.error} success={state.success} />

      {showAddForm && (
        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3 mb-4 bg-gray-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-medium mb-1">Color</label>
            <select
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black bg-white"
            >
              <option value="">Selecciona...</option>
              {KNOWN_COLORS.map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
              <option value={OTHER_COLOR}>Otro...</option>
            </select>
          </div>

          {color === OTHER_COLOR && (
            <div>
              <label className="block text-xs font-medium mb-1">Color personalizado</label>
              <input
                value={customColor}
                onChange={(e) => setCustomColor(e.target.value)}
                className="border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Talla</label>
            <select
              value={size}
              onChange={(e) => setSize(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black bg-white"
            >
              <option value="">Selecciona...</option>
              {SIZE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Agregar'}
          </button>
        </form>
      )}

      {sorted.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">Sin variantes todavía</p>
      ) : (
        <div className="flex flex-col divide-y">
          {sorted.map((variant) => {
            const busy = pendingId === variant.id
            return (
              <div key={variant.id} className="flex items-center justify-between py-3 gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                  <span
                    className="w-5 h-5 rounded-full border shrink-0"
                    style={{ backgroundColor: getColorValue(variant.color) }}
                  />
                  <span className="text-sm font-medium">{variant.color}</span>
                  <span className="text-sm text-gray-500 border rounded px-2 py-0.5">{variant.size}</span>
                </div>

                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm text-gray-600">
                    <input
                      type="checkbox"
                      checked={variant.available}
                      disabled={busy}
                      onChange={() => handleToggle(variant)}
                    />
                    Disponible
                  </label>

                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(variant.id)}
                    disabled={busy}
                    className="text-gray-400 hover:text-red-600 transition disabled:opacity-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Eliminar variante"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
      />
    </div>
  )
}
