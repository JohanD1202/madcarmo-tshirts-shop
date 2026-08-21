import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'

type VariantDisplaySize = 'sm' | 'md'
type VariantDisplayLayout = 'stacked' | 'inline'

type VariantDisplayProps = {
  color?: string | null
  // Hex ya conocido del swatch (ej. cap.color_hex, ver
  // 20260828000002_cap_color.sql) — cuando viene presente, pinta el
  // círculo con ESTE valor en vez de resolverlo por nombre contra
  // getColorValue (evita depender de que `color` matchee un nombre
  // conocido de COLOR_MAP/APPAREL_COLOR_PALETTE). Nunca cambia `colorLabel`
  // (sigue mostrando formatColorName(color) igual que siempre) — opcional,
  // así que todo llamador existente (que nunca lo pasa) mantiene el mismo
  // comportamiento de resolver por nombre, sin ningún cambio.
  colorHex?: string | null
  size?: string | null
  // 'md' para los contextos que el diseño pide "ligeramente más grandes"
  // (carrito, panel Admin); 'sm' (default) para el resto — misma
  // presentación en toda la app, solo cambia la escala.
  displaySize?: VariantDisplaySize
  // 'stacked' (default, sin cambios): círculo solo, "Color: X" debajo,
  // "Talla: X" debajo de eso — usado en Mi Cuenta > Pedidos, rastrear
  // pedido y detalle de pedido admin. 'inline': círculo y "Color: X" en la
  // misma fila (pedido explícitamente para carrito/checkout), "Talla: X"
  // debajo de esa fila. Mismo componente, misma lógica de color — solo
  // cambia el layout, nunca el nombre/valor visual del color.
  layout?: VariantDisplayLayout
  // true: renderiza ÚNICAMENTE el círculo de color, sin "Color: X" ni
  // "Talla: X" — para pegarlo inline justo después de un texto ya armado en
  // otro lugar (ver items de combo en Admin → Pedidos y el PDF de pedido:
  // "... (Referencia: MDC-0040) ●"). Reutiliza exactamente el mismo swatch
  // (misma lógica de color/tamaño) que ya usan 'stacked'/'inline' — nunca
  // una segunda implementación del círculo. Ignora `layout`/`size` (no hay
  // nada más que mostrar en este modo). Opcional: cualquier llamador
  // existente (que nunca lo pasa) sigue exactamente igual.
  swatchOnly?: boolean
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
// carrito, checkout, pedidos (Mi Cuenta/Admin/rastreo). "Color: Negro" y
// "Talla: X" siempre en negrita, nunca "negro - L" en una sola línea sin
// prefijo.
//
// Distinto del selector del detalle de producto (ver ColorSelector/
// ProductPurchasePanel): ahí se muestra el nombre del color SIN el prefijo
// "Color:" (es un selector, no un dato ya decidido) y la talla vive en su
// propio selector aparte, sin mezclarse con esta presentación.
//
// Reutiliza getColorValue/formatColorName (lib/constants/color_map.ts,
// lib/utils/format_color_name.ts) — la MISMA lógica de nombre/valor visual
// que usan ColorSelector/SizeSelector. Nunca reimplementa el mapeo acá.
export default function VariantDisplay({
  color,
  colorHex,
  size,
  displaySize = 'sm',
  layout = 'stacked',
  swatchOnly = false,
  className = '',
}: VariantDisplayProps) {
  if (!color && !size) return <span className={`text-sm text-gray-400 dark:text-gray-500 ${className}`}>—</span>

  const swatch = color && (
    <span
      className={`rounded-full border border-gray-300 dark:border-gray-800 shrink-0 ${SWATCH_DIMENSION[displaySize]}`}
      style={{ backgroundColor: colorHex || getColorValue(color) }}
      title={swatchOnly ? formatColorName(color) : undefined}
      aria-hidden={swatchOnly ? undefined : 'true'}
    />
  )

  // inline-flex (no un <span> inline plano) en el wrapper: el swatch interno
  // es un elemento no-reemplazado, así que su width/height fijo (ver
  // SWATCH_DIMENSION) no tendría efecto en flujo de texto normal (CSS los
  // ignora en elementos inline) — como flex item sí los respeta, sin
  // depender de que cada llamador se acuerde de pasarlo por className.
  if (swatchOnly) return swatch ? <span className={`inline-flex align-middle ${className}`}>{swatch}</span> : null

  const colorLabel = color && <span className={`${LABEL_TEXT[displaySize]} text-gray-900 dark:text-gray-100`}>Color: {formatColorName(color)}</span>
  const sizeLabel = size && <span className={`${LABEL_TEXT[displaySize]} text-gray-900 dark:text-gray-100`}>Talla: {size}</span>

  if (layout === 'inline') {
    return (
      <div className={`flex flex-col items-start gap-1 ${className}`}>
        {color && (
          <div className="flex items-center gap-2">
            {swatch}
            {colorLabel}
          </div>
        )}
        {sizeLabel}
      </div>
    )
  }

  return (
    <div className={`flex flex-col items-start gap-1 ${className}`}>
      {swatch}
      {colorLabel}
      {sizeLabel}
    </div>
  )
}
