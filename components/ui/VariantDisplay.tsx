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
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
}

const LABEL_TEXT: Record<VariantDisplaySize, string> = {
  sm: 'text-sm font-bold',
  md: 'text-base font-bold',
}

// Presentación de solo lectura de una variante (color + talla) ya elegida —
// carrito, checkout, pedidos (Mi Cuenta/Admin/rastreo). Círculo relleno con
// el color arriba, "Color: Negro" debajo y "Talla: X" debajo de eso, TODO en
// negrita — apilado verticalmente, nunca "negro - L" en una sola línea.
//
// Distinto del selector del detalle de producto (ver ColorSelector/
// ProductPurchasePanel): ahí se muestra el nombre del color SIN el prefijo
// "Color:" (es un selector, no un dato ya decidido) y la talla vive en su
// propio selector aparte, sin mezclarse con esta presentación.
//
// Reutiliza getColorValue/formatColorName (lib/constants/color_map.ts,
// lib/utils/format_color_name.ts) — la MISMA lógica de nombre/valor visual
// que usan ColorSelector/SizeSelector. Nunca reimplementa el mapeo acá.
export default function VariantDisplay({ color, size, displaySize = 'sm', className = '' }: VariantDisplayProps) {
  if (!color && !size) return <span className={`text-sm text-gray-400 ${className}`}>—</span>

  return (
    <div className={`flex flex-col items-start gap-1 ${className}`}>
      {color && (
        <span
          className={`rounded-full border border-gray-300 ${SWATCH_DIMENSION[displaySize]}`}
          style={{ backgroundColor: getColorValue(color) }}
          aria-hidden="true"
        />
      )}
      {color && <span className={`${LABEL_TEXT[displaySize]} text-gray-900`}>Color: {formatColorName(color)}</span>}
      {size && <span className={`${LABEL_TEXT[displaySize]} text-gray-900`}>Talla: {size}</span>}
    </div>
  )
}
