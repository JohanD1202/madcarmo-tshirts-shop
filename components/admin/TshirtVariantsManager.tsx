'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { addVariantAction, deleteVariantAction } from '@/lib/actions/admin_tshirts_actions'
import { buildColorGroups, type ColorGroup } from '@/lib/utils/tshirt_variant_groups'
import ColorPickerModal from './ColorPickerModal'
import FormAlert from './FormAlert'

type TshirtVariantsManagerProps = {
  tshirtId: string
  variants: TshirtVariant[]
}

// Agrupa las variantes REALMENTE existentes por color (buildColorGroups, ver
// lib/utils/tshirt_variant_groups.ts — compartido con BulkVariantsPicker en
// Carga Masiva) — a propósito, esta es la única fuente de verdad: ya no se
// inyectan colores conocidos (KNOWN_COLORS) como filas "fantasma" sin
// ninguna variante creada. Para agregar un color nuevo (conocido o
// personalizado) se usa "Otro color" (ColorPickerModal), que crea variantes
// reales de inmediato — nunca aparece un color que no tenga al menos una
// variante asociada a esta camiseta.

// Componente compartido por creación (ver /admin/camisetas/[id], una vez ya
// existe la fila — createTshirtAction ya inserta la matriz completa de
// KNOWN_COLORS × SIZE_ORDER al crear) y edición: grilla horizontal de
// colores con checkbox + tallas debajo, reutilizando addVariantAction/
// deleteVariantAction (sin lógica nueva de servidor). Marcar/desmarcar
// persiste al instante, sin confirmación ni estados adicionales — el
// checkbox mismo es la acción.
export default function TshirtVariantsManager({ tshirtId, variants }: TshirtVariantsManagerProps) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const groups = buildColorGroups(variants)

  function addOne(color: string, size: string) {
    const formData = new FormData()
    formData.set('tshirtId', tshirtId)
    formData.set('color', color)
    formData.set('size', size)
    return addVariantAction({}, formData)
  }

  // Desmarcar el color completo elimina todas sus tallas — al no quedar
  // ninguna variante de ese color, buildColorGroups deja de mostrarlo por
  // completo (no queda como fila vacía).
  function handleRemoveColor(group: ColorGroup<TshirtVariant>) {
    setBusyKey(group.name)
    startTransition(async () => {
      const ids = Object.values(group.sizes).filter((v): v is TshirtVariant => Boolean(v)).map((v) => v.id)
      const results = await Promise.all(ids.map((id) => deleteVariantAction(id, tshirtId)))
      const firstError = results.find((r) => r.error)
      setBusyKey(null)
      if (firstError?.error) setState({ error: firstError.error })
      router.refresh()
    })
  }

  function handleAddSize(group: ColorGroup<TshirtVariant>, size: string) {
    setState({})
    setBusyKey(`${group.name}-${size}`)
    startTransition(async () => {
      const result = await addOne(group.name, size)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  function handleRemoveSize(group: ColorGroup<TshirtVariant>, size: string, variant: TshirtVariant) {
    setBusyKey(`${group.name}-${size}`)
    startTransition(async () => {
      const result = await deleteVariantAction(variant.id, tshirtId)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  // Crea de una sola vez todas las combinaciones color+talla elegidas para
  // el color nuevo (ver ColorPickerModal: mismo patrón de checkbox que la
  // grilla principal, con selección múltiple de tallas) — funciona igual
  // para un color de la paleta o para uno que ya existía y se había quitado.
  function handleCreateCustomColor(input: { name: string; sizes: string[] }) {
    setColorPickerOpen(false)
    setState({})
    setBusyKey(input.name)
    startTransition(async () => {
      const results = await Promise.all(input.sizes.map((size) => addOne(input.name, size)))
      const firstError = results.find((r) => r.error)
      setBusyKey(null)
      if (firstError?.error) setState({ error: firstError.error })
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold">Variantes</h2>
      </div>

      <FormAlert error={state.error} success={state.success} />

      {groups.length === 0 && (
        <p className="text-sm text-gray-400 mb-4">Esta camiseta todavía no tiene ninguna variante.</p>
      )}

      <div className="flex flex-wrap gap-3 mb-4">
        {groups.map((group) => {
          const busy = busyKey === group.name
          return (
            <label
              key={group.name}
              className={`flex items-center gap-2 border border-black rounded-lg px-3 py-2 cursor-pointer transition ${
                busy ? 'opacity-50' : ''
              }`}
            >
              <input type="checkbox" checked disabled={busy} onChange={() => handleRemoveColor(group)} />
              <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: group.hex }} />
              <span className="text-sm">{group.name}</span>
            </label>
          )
        })}
        <button
          type="button"
          onClick={() => setColorPickerOpen(true)}
          className="flex items-center gap-1 text-sm border border-dashed rounded-lg px-3 py-2 hover:border-black transition"
        >
          <Plus size={14} /> Otro color
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {groups.map((group) => (
          <div key={group.name} className="bg-gray-50 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: group.hex }} />
              <span className="text-sm font-medium">{group.name}</span>
            </div>
            <div className="flex flex-wrap gap-4">
              {SIZE_ORDER.map((size) => {
                const variant = group.sizes[size]
                const busy = busyKey === `${group.name}-${size}` || (variant && busyKey === variant.id)
                return (
                  <label key={size} className={`flex items-center gap-2 text-sm ${busy ? 'opacity-50' : ''}`}>
                    <input
                      type="checkbox"
                      checked={Boolean(variant)}
                      disabled={busy}
                      onChange={() => (variant ? handleRemoveSize(group, size, variant) : handleAddSize(group, size))}
                    />
                    {size}
                  </label>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <ColorPickerModal
        open={colorPickerOpen}
        existingNames={groups.map((g) => g.name)}
        onCancel={() => setColorPickerOpen(false)}
        onConfirm={handleCreateCustomColor}
      />
    </div>
  )
}
