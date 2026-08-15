'use client'

import { useState } from 'react'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

type ProductCardQuantityControlProps = {
  value: number
  onChange: (value: number) => void
}

// Control compacto de cantidad para la esquina superior derecha de
// ProductCard (visible solo durante el hover de la tarjeta, ver
// ProductCard.tsx). Reutiliza QuantitySelector tal cual (mismo componente
// que ya usa ProductPurchasePanel en el detalle de producto) para el
// contenido expandido — sin reimplementar la lógica de −/+/clamp en un
// segundo lugar.
//
// Colapsado: un botón redondo de 40px (mismo ancho que un segmento de
// QuantitySelector) que solo muestra la cantidad actual, superpuesto sobre
// QuantitySelector (que ya está montado detrás, solo recortado por
// overflow-hidden) — evita que el contenido "aparezca de golpe" a mitad de
// la animación de ancho. Expandido: el ancho crece hacia la izquierda
// (ancla en `right`, ver el div contenedor en ProductCard.tsx) revelando
// los tres segmentos de QuantitySelector.
export default function ProductCardQuantityControl({ value, onChange }: ProductCardQuantityControlProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div
      className="relative"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      // Evita que un click en −/+ (o en el botón compacto) navegue al
      // detalle de producto — mismo criterio que handleSelectSize/
      // handleAddToCart en ProductCard.tsx, la tarjeta entera es un <Link>.
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div
        className={`
          overflow-hidden rounded-full bg-white/90 backdrop-blur-md border border-gray-300
          transition-[width] duration-200 ease-out
          ${expanded ? 'w-[150px]' : 'w-10'}
        `}
      >
        <QuantitySelector value={value} onChange={onChange} />
      </div>

      {!expanded && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={`Cantidad: ${value}. Mostrar selector de cantidad`}
          className="absolute inset-0 w-10 h-10 flex items-center justify-center text-sm font-medium rounded-full"
        >
          {value}
        </button>
      )}
    </div>
  )
}
