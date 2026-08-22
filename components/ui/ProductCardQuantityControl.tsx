'use client'

import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

type ProductCardQuantityControlProps = {
  value: number
  onChange: (value: number) => void
  // Agrega al carrito con la talla/cantidad actuales de la tarjeta — misma
  // función que ya dispara el botón "AGREGAR AL CARRITO" del panel inferior
  // (ver handleAddToCart en ProductCard.tsx), reutilizada tal cual para no
  // duplicar esa lógica en un segundo sitio.
  onAddToCart: (e: React.MouseEvent) => void
  // Tope real de stock disponible (Fase 4A, ver CapCard.tsx) — pasado tal
  // cual a QuantitySelector. Opcional: los llamadores que no lo pasan
  // mantienen el tope por defecto de QuantitySelector (999).
  max?: number
}

// Control compacto de cantidad + carrito para la esquina superior derecha de
// ProductCard (visible solo durante el hover de la tarjeta, ver
// ProductCard.tsx). Reutiliza QuantitySelector tal cual (mismo componente
// que ya usa ProductPurchasePanel en el detalle de producto) para el
// stepper −/+ — sin reimplementar esa lógica en un segundo lugar.
//
// A diferencia del diseño anterior, el botón de carrito NO se superpone ni
// se desmonta al expandirse: es un elemento propio, siempre montado y
// clickeable, con el stepper creciendo a su izquierda (ver `gap`/`width`
// abajo) — así nunca desaparece ni interfiere con el −/+ del stepper cuando
// ambos están visibles a la vez.
export default function ProductCardQuantityControl({ value, onChange, onAddToCart, max }: ProductCardQuantityControlProps) {
  const [hovered, setHovered] = useState(false)
  // Persiste visible una vez que el usuario ya cambió la cantidad (value >
  // 1), aunque el mouse haya salido de este control — mismo criterio que el
  // showOverlay del card (ver ProductCard.tsx/CapCard.tsx/ComboCard.tsx):
  // solo se reinicia al recargar la página (value vuelve a 1 con el resto
  // del estado del componente).
  const expanded = hovered || value > 1

  return (
    <div
      className={`flex items-center h-10 ${expanded ? 'gap-1' : 'gap-0'}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      // Evita que un click en −/+ (o en el botón de carrito) navegue al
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
          ${expanded ? 'w-[150px]' : 'w-0 border-0'}
        `}
      >
        <QuantitySelector value={value} onChange={onChange} max={max} lightBg />
      </div>

      <button
        type="button"
        onClick={onAddToCart}
        aria-label={`Agregar ${value} al carrito`}
        className="
          relative shrink-0 w-10 h-10 flex items-center justify-center rounded-full
          bg-white/90 backdrop-blur-md border border-gray-300 text-black
          hover:bg-black hover:text-white transition
        "
      >
        <ShoppingCart size={16} />
        {value > 1 && (
          // Color propio (no hereda del botón) para seguir siendo legible
          // tanto en reposo como en hover, cuando el botón pasa a fondo negro.
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-medium leading-4 text-center">
            {value}
          </span>
        )}
      </button>
    </div>
  )
}
