'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { addVariantAction, deleteVariantAction } from '@/lib/actions/admin_tshirts_actions'
import ColorPickerModal from './ColorPickerModal'
import FormAlert from './FormAlert'

type TshirtVariantsManagerProps = {
  tshirtId: string
  variants: TshirtVariant[]
}

type ColorGroup = {
  name: string
  hex: string
  sizes: Partial<Record<string, TshirtVariant>>
}

// Agrupa las variantes existentes por color y agrega, al final, cualquier
// color conocido (KNOWN_COLORS) que hoy no tenga ninguna variante — así el
// admin puede volver a habilitarlo desde la misma grilla en vez de tener que
// recrearlo talla por talla.
function buildColorGroups(variants: TshirtVariant[]): ColorGroup[] {
  const byKey = new Map<string, ColorGroup>()

  for (const variant of variants) {
    const key = variant.color.trim().toLowerCase()
    // formatColorName aquí para que colores ya guardados en minúscula (datos
    // previos a este formato) también se muestren en Title Case, sin migrar
    // la base de datos.
    const group = byKey.get(key) ?? { name: formatColorName(variant.color), hex: getColorValue(variant.color), sizes: {} }
    group.sizes[variant.size] = variant
    byKey.set(key, group)
  }

  for (const known of KNOWN_COLORS) {
    const key = known.toLowerCase()
    if (!byKey.has(key)) {
      byKey.set(key, { name: formatColorName(known), hex: getColorValue(known), sizes: {} })
    }
  }

  const knownOrder = KNOWN_COLORS.map((c) => c.toLowerCase())
  return Array.from(byKey.entries())
    .sort(([a], [b]) => {
      const ia = knownOrder.indexOf(a)
      const ib = knownOrder.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
    .map(([, group]) => group)
}

function isEnabled(group: ColorGroup): boolean {
  return Object.keys(group.sizes).length > 0
}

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

  function handleEnableColor(group: ColorGroup) {
    setState({})
    setBusyKey(group.name)
    startTransition(async () => {
      const results = await Promise.all(SIZE_ORDER.map((size) => addOne(group.name, size)))
      const firstError = results.find((r) => r.error)
      setBusyKey(null)
      if (firstError?.error) setState({ error: firstError.error })
      router.refresh()
    })
  }

  function handleDisableColor(group: ColorGroup) {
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

  function handleAddSize(group: ColorGroup, size: string) {
    setState({})
    setBusyKey(`${group.name}-${size}`)
    startTransition(async () => {
      const result = await addOne(group.name, size)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  function handleRemoveSize(group: ColorGroup, size: string, variant: TshirtVariant) {
    setBusyKey(`${group.name}-${size}`)
    startTransition(async () => {
      const result = await deleteVariantAction(variant.id, tshirtId)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  // Crea de una sola vez todas las combinaciones color+talla elegidas para
  // el color personalizado (ver ColorPickerModal: mismo patrón de checkbox
  // que la grilla principal, ahora con selección múltiple de tallas).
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

      <div className="flex flex-wrap gap-3 mb-4">
        {groups.map((group) => {
          const enabled = isEnabled(group)
          const busy = busyKey === group.name
          return (
            <label
              key={group.name}
              className={`flex items-center gap-2 border rounded-lg px-3 py-2 cursor-pointer transition ${
                enabled ? 'border-black' : 'border-gray-200 text-gray-400'
              } ${busy ? 'opacity-50' : ''}`}
            >
              <input
                type="checkbox"
                checked={enabled}
                disabled={busy}
                onChange={() => (enabled ? handleDisableColor(group) : handleEnableColor(group))}
              />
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
        {groups
          .filter((group) => isEnabled(group))
          .map((group) => (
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
                        onChange={() =>
                          variant ? handleRemoveSize(group, size, variant) : handleAddSize(group, size)
                        }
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
        existingNames={groups.filter((g) => isEnabled(g)).map((g) => g.name)}
        onCancel={() => setColorPickerOpen(false)}
        onConfirm={handleCreateCustomColor}
      />
    </div>
  )
}
