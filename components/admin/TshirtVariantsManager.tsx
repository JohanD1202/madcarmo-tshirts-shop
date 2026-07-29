'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import {
  addVariantAction,
  toggleVariantAvailabilityAction,
  deleteVariantAction,
} from '@/lib/actions/admin_tshirts_actions'
import ColorPickerModal from './ColorPickerModal'
import ConfirmDialog from './ConfirmDialog'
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
    const group = byKey.get(key) ?? { name: variant.color, hex: getColorValue(variant.color), sizes: {} }
    group.sizes[variant.size] = variant
    byKey.set(key, group)
  }

  for (const known of KNOWN_COLORS) {
    const key = known.toLowerCase()
    if (!byKey.has(key)) {
      byKey.set(key, { name: known[0].toUpperCase() + known.slice(1), hex: getColorValue(known), sizes: {} })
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
// KNOWN_COLORS × SIZE_ORDER al crear) y edición: misma grilla horizontal de
// colores con checkbox + tallas debajo, reutilizando addVariantAction/
// deleteVariantAction/toggleVariantAvailabilityAction (sin lógica nueva de
// servidor) — cada marca/desmarca persiste al instante, igual que el resto
// del panel admin.
export default function TshirtVariantsManager({ tshirtId, variants }: TshirtVariantsManagerProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [confirmRemoveColor, setConfirmRemoveColor] = useState<ColorGroup | null>(null)
  const [confirmRemoveSize, setConfirmRemoveSize] = useState<{ group: ColorGroup; size: string; variant: TshirtVariant } | null>(null)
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
      setConfirmRemoveColor(null)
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
      setConfirmRemoveSize(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  function handleToggleAvailable(variant: TshirtVariant) {
    setBusyKey(variant.id)
    startTransition(async () => {
      const result = await toggleVariantAvailabilityAction(variant.id, tshirtId, !variant.available)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
      router.refresh()
    })
  }

  function handleCreateCustomColor(input: { name: string; size: string }) {
    setColorPickerOpen(false)
    setState({})
    setBusyKey(input.name)
    startTransition(async () => {
      const result = await addOne(input.name, input.size)
      setBusyKey(null)
      if (result.error) setState({ error: result.error })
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
                onChange={() => (enabled ? setConfirmRemoveColor(group) : handleEnableColor(group))}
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
                    <div key={size} className={`flex items-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={Boolean(variant)}
                          disabled={busy}
                          onChange={() =>
                            variant ? setConfirmRemoveSize({ group, size, variant }) : handleAddSize(group, size)
                          }
                        />
                        {size}
                      </label>
                      {variant && (
                        <label className="flex items-center gap-1 text-xs text-gray-500">
                          <input
                            type="checkbox"
                            checked={variant.available}
                            disabled={busy}
                            onChange={() => handleToggleAvailable(variant)}
                          />
                          Disponible
                        </label>
                      )}
                    </div>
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

      <ConfirmDialog
        open={confirmRemoveColor !== null}
        title={`Quitar "${confirmRemoveColor?.name ?? ''}"`}
        description="Se eliminarán todas las tallas de este color. Esta acción no se puede deshacer."
        confirmLabel="Quitar"
        danger
        pending={isPending}
        onCancel={() => setConfirmRemoveColor(null)}
        onConfirm={() => confirmRemoveColor && handleDisableColor(confirmRemoveColor)}
      />

      <ConfirmDialog
        open={confirmRemoveSize !== null}
        title="Eliminar variante"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmRemoveSize(null)}
        onConfirm={() =>
          confirmRemoveSize && handleRemoveSize(confirmRemoveSize.group, confirmRemoveSize.size, confirmRemoveSize.variant)
        }
      />
    </div>
  )
}
