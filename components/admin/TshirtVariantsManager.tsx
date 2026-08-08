'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { addVariantAction, deleteVariantAction } from '@/lib/actions/admin_tshirts_actions'
import { buildColorGroups, type ColorGroup } from '@/lib/utils/tshirt_variant_groups'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import ColorPickerModal from './ColorPickerModal'
import FormAlert from './FormAlert'

type TshirtVariantsManagerProps = {
  tshirtId: string
  variants: TshirtVariant[]
}

// Agrupa las variantes REALMENTE existentes por color (buildColorGroups, ver
// lib/utils/tshirt_variant_groups.ts — compartido con BulkVariantsPicker en
// Carga Masiva) — a propósito, esta sigue siendo la única fuente de verdad
// de qué colores están "elegidos": un color solo existe acá si tiene al
// menos una variante real. La paleta de colores clásicos (KNOWN_COLORS,
// mismo set que createTshirtAction usa como default para camisetas nuevas)
// se ofrece además como acceso rápido en el selector: tocar un color de la
// paleta que todavía no está elegido lo agrega con TODAS las tallas (mismo
// default), tocar uno ya elegido lo quita por completo — igual que antes,
// solo que ahora es un círculo en vez de un checkbox. "Otro color" sigue
// disponible para nombres fuera de esa paleta.
export default function TshirtVariantsManager({ tshirtId, variants }: TshirtVariantsManagerProps) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const groups = buildColorGroups(variants)

  const knownColorNames = KNOWN_COLORS.map(formatColorName)
  const paletteColors = [
    ...knownColorNames,
    ...groups.map((g) => g.name).filter((name) => !knownColorNames.some((k) => k.toLowerCase() === name.toLowerCase())),
  ]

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

  // Agrega un color de la paleta que todavía no tiene ninguna variante —
  // mismo patrón por lotes que handleCreateCustomColor (una llamada por
  // talla, en paralelo), solo que con SIZE_ORDER completo en vez de una
  // selección hecha en el modal.
  function handleAddKnownColor(color: string) {
    setState({})
    setBusyKey(color)
    startTransition(async () => {
      const results = await Promise.all(SIZE_ORDER.map((size) => addOne(color, size)))
      const firstError = results.find((r) => r.error)
      setBusyKey(null)
      if (firstError?.error) setState({ error: firstError.error })
      router.refresh()
    })
  }

  function handleToggleColor(color: string) {
    const existing = groups.find((g) => g.name.toLowerCase() === color.toLowerCase())
    if (existing) handleRemoveColor(existing)
    else handleAddKnownColor(color)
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
  // el color nuevo (ver ColorPickerModal) — funciona igual para un color
  // fuera de la paleta que para uno que ya existía y se había quitado.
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

      <div className="flex items-start gap-4 flex-wrap mb-6">
        <ColorSelector
          colors={paletteColors}
          isSelected={(color) => groups.some((g) => g.name.toLowerCase() === color.toLowerCase())}
          isDisabled={(color) => busyKey === color || busyKey === groups.find((g) => g.name.toLowerCase() === color.toLowerCase())?.name}
          onSelect={handleToggleColor}
        />
        <button
          type="button"
          onClick={() => setColorPickerOpen(true)}
          className="flex items-center gap-1 text-sm border border-dashed rounded-lg px-3 py-2 hover:border-black transition self-start"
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
            <SizeSelector
              sizes={SIZE_ORDER}
              isSelected={(size) => Boolean(group.sizes[size])}
              isDisabled={(size) => {
                const variant = group.sizes[size]
                return busyKey === `${group.name}-${size}` || (variant ? busyKey === variant.id : false)
              }}
              onSelect={(size) => {
                const variant = group.sizes[size]
                if (variant) handleRemoveSize(group, size, variant)
                else handleAddSize(group, size)
              }}
            />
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
