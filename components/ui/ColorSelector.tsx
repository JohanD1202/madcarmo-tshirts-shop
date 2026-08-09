import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'

type ColorSelectorProps = {
  colors: string[]
  isSelected: (color: string) => boolean
  onSelect: (color: string) => void
  isDisabled?: (color: string) => boolean
  className?: string
}

// Selector visual de color — círculo relleno + nombre debajo (Title Case).
// El propio círculo ES el control: no hay checkbox aparte. Fuente única
// para "cómo se elige un color" en toda la app: el detalle de producto
// (selección única — un color comprado a la vez) y el panel Admin
// (selección múltiple — construir la matriz de variantes de una camiseta)
// comparten este mismo componente/estilos; lo único que cambia entre ellos
// es qué decide `isSelected`/`onSelect` en cada llamador, nunca la
// presentación ni la lógica de color (getColorValue/formatColorName, ver
// lib/constants/color_map.ts / lib/utils/format_color_name.ts).
export default function ColorSelector({ colors, isSelected, onSelect, isDisabled, className = '' }: ColorSelectorProps) {
  return (
    <div className={`flex gap-4 flex-wrap ${className}`}>
      {colors.map((color) => {
        const selected = isSelected(color)
        const disabled = isDisabled?.(color) ?? false
        return (
          <button
            key={color}
            type="button"
            onClick={() => onSelect(color)}
            disabled={disabled}
            aria-pressed={selected}
            title={formatColorName(color)}
            className={`flex flex-col items-center gap-1.5 shrink-0 ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <span
              className={`w-9 h-9 rounded-full border transition ${
                selected ? 'border-black ring-2 ring-black ring-offset-2 dark:ring-offset-gray-900' : 'border-gray-300 dark:border-gray-700 hover:border-gray-500 dark:hover:border-gray-400'
              }`}
              style={{ backgroundColor: getColorValue(color) }}
            />
            <span className={`text-xs whitespace-nowrap ${selected ? 'font-semibold text-black dark:text-gray-100' : 'text-gray-600 dark:text-gray-400'}`}>
              {formatColorName(color)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
