'use client'

export type ChipOption = { id: string; label: string }

type ChipMultiSelectProps = {
  options: ChipOption[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
  // Opt-in: se sigue viendo como chips/checkbox, pero se comporta como
  // selección única — elegir uno reemplaza al anterior, volver a pulsar el
  // ya elegido lo desmarca. `selectedIds`/`onChange` siguen siendo arrays
  // (nunca más de un elemento) para no tocar a los demás usos multi-select
  // de este mismo componente (géneros, etiquetas, promociones...) — ver
  // categorías en TshirtForm/AdminTshirtsFilterForm/CategoryFilterBar.
  singleSelect?: boolean
}

// Selector de chips/tags, reutilizado por el formulario admin crear/editar
// (categorías y géneros), el filtro del listado admin y el filtro de
// categoría de la tienda. Mismo lenguaje visual que ya existía en
// CategoryFilterBar/ProductPurchasePanel (bg-black seleccionado / border
// gris no seleccionado), ahora extraído a un solo componente.
export default function ChipMultiSelect({ options, selectedIds, onChange, singleSelect = false }: ChipMultiSelectProps) {
  function toggle(id: string) {
    if (singleSelect) {
      onChange(selectedIds.includes(id) ? [] : [id])
      return
    }

    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((existing) => existing !== id)
        : [...selectedIds, id]
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = selectedIds.includes(option.id)
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => toggle(option.id)}
            className={`px-4 py-2 rounded-full text-sm border transition ${
              selected ? 'bg-black text-white border-black' : 'border-gray-300 dark:border-gray-700 hover:border-black dark:hover:border-gray-400'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
