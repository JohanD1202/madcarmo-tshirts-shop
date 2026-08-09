type SizeSelectorProps = {
  sizes: readonly string[]
  isSelected: (size: string) => boolean
  onSelect: (size: string) => void
  isDisabled?: (size: string) => boolean
  className?: string
  // Clases del estado "elegido" — override puntual del detalle de producto
  // (ver ProductPurchasePanel.tsx) para que se vea fondo blanco/texto negro
  // en modo oscuro sin tocar el look del panel Admin, que reusa este mismo
  // componente y debe quedar exactamente igual.
  selectedClassName?: string
}

// Selector visual de talla — card/botón cuadrado, mismo diseño en toda la
// app: detalle de producto (selección única, con tallas no disponibles
// deshabilitadas vía `isDisabled`) y panel Admin (selección múltiple, sin
// concepto de disponibilidad). El llamador decide qué significa "elegido" y
// qué pasa al hacer click (`isSelected`/`onSelect`); este componente solo
// presenta.
export default function SizeSelector({
  sizes,
  isSelected,
  onSelect,
  isDisabled,
  className = '',
  selectedClassName = 'bg-black text-white border-black',
}: SizeSelectorProps) {
  return (
    <div className={`flex gap-2 flex-wrap ${className}`}>
      {sizes.map((size) => {
        const selected = isSelected(size)
        const disabled = isDisabled?.(size) ?? false
        return (
          <button
            key={size}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(size)}
            aria-pressed={selected}
            className={`
              w-12 h-12 rounded-lg text-sm border transition
              ${disabled
                ? 'text-gray-300 dark:text-gray-600 border-gray-200 dark:border-gray-800 cursor-not-allowed line-through'
                : selected
                  ? selectedClassName
                  : 'border-gray-300 dark:border-gray-700 hover:border-black dark:hover:border-gray-400'}
            `}
          >
            {size}
          </button>
        )
      })}
    </div>
  )
}
