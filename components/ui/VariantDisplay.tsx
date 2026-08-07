import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'

type VariantDisplaySize = 'sm' | 'md'

type VariantDisplayProps = {
  color?: string | null
  size?: string | null
  // 'md' para los contextos que el diseño pide "ligeramente más grandes"
  // (carrito, panel Admin); 'sm' (default) para el resto — misma
  // presentación en toda la app, solo cambia la escala.
  displaySize?: VariantDisplaySize
  className?: string
}

const SWATCH_DIMENSION: Record<VariantDisplaySize, string> = {
  sm: 'w-3 h-3',
  md: 'w-4 h-4',
}

const COLOR_NAME_TEXT: Record<VariantDisplaySize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
}

const SIZE_TEXT: Record<VariantDisplaySize, string> = {
  sm: 'text-sm font-semibold',
  md: 'text-base font-bold',
}

// Presentación de solo lectura de una variante (color + talla) ya elegida —
// carrito, checkout, pedidos (Mi Cuenta/Admin/rastreo). Círculo relleno con
// el color debajo del cual va el nombre (Title Case), y "Talla: X" en
// negrita aparte — reemplaza el patrón inconsistente "negro - L" que había
// en cada uno de esos lugares por una única fuente de verdad visual.
//
// Reutiliza getColorValue/formatColorName (lib/constants/color_map.ts,
// lib/utils/format_color_name.ts) — la MISMA lógica de nombre/valor visual
// que ya usan los selectores interactivos (ProductPurchasePanel, admin
// TshirtVariantsManager/BulkVariantsPicker/ColorPickerModal). Esos
// selectores NO usan este componente a propósito: su UI (botones
// seleccionables, checkboxes) es estructuralmente distinta de "mostrar una
// variante ya decidida", pero comparten exactamente la misma fuente de
// color/nombre, así que nunca pueden mostrar un color distinto entre sí.
export default function VariantDisplay({ color, size, displaySize = 'sm', className = '' }: VariantDisplayProps) {
  if (!color && !size) return <span className={`text-sm text-gray-400 ${className}`}>—</span>

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {color && (
        <div className="flex flex-col items-center gap-1 shrink-0">
          <span
            className={`rounded-full border border-gray-300 ${SWATCH_DIMENSION[displaySize]}`}
            style={{ backgroundColor: getColorValue(color) }}
            aria-hidden="true"
          />
          <span className={`${COLOR_NAME_TEXT[displaySize]} font-medium text-gray-700 whitespace-nowrap`}>
            {formatColorName(color)}
          </span>
        </div>
      )}
      {size && <span className={`${SIZE_TEXT[displaySize]} text-gray-900 whitespace-nowrap`}>Talla: {size}</span>}
    </div>
  )
}
