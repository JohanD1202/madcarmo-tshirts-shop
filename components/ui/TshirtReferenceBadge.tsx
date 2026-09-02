'use client'

import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'

type TshirtReferenceBadgeProps = {
  reference: string
  className?: string
  // 'base' (default, sin cambios) en todos lados; 'sm' — mismo negrita,
  // fuente ligeramente menor — pedido para checkout/admin, donde la fila
  // del producto es más compacta; 'xs' — un paso más pequeño, para el
  // drawer del carrito en móvil (columna muy angosta).
  size?: 'base' | 'sm' | 'xs'
}

// Referencia autogenerada por el sistema (ver
// supabase/migrations/20260730000000_tshirt_reference_auto_generation.sql):
// puramente de lectura en toda la UI, nunca un input. Solo permite copiarla
// al portapapeles — no hay ningún estado editable acá.
//
// Estilo (negrita, un poco más grande, buen contraste) vive AQUÍ como base
// del componente, no en cada callsite — es la única fuente de verdad visual
// para "cómo se ve una referencia MDC-xxxx" en toda la app (cliente, admin,
// carga/edición masiva, pedidos...). Los callsites solo deben pasar
// className para espaciado/layout (mt-0.5, etc.), nunca para cambiar tamaño
// o color de texto — si se necesitara otra jerarquía visual, se ajusta acá,
// no reintroduciendo un "text-xs text-gray-400" suelto en cada lugar.
//
// El propio componente arma "Referencia: MDC-0001" completo (label + valor,
// ambos en negrita) — los callsites nunca escriben "Referencia:" aparte,
// para que no exista un lugar con el label en negrita y otro sin ella.
//
// Vive en components/ui/ (no components/admin/) porque se usa tanto en
// tienda (app/producto/[slug]) como en admin — una referencia MDC-xxxx no es
// un concepto exclusivo del panel de administración.
const TEXT_SIZE: Record<'base' | 'sm' | 'xs', string> = {
  base: 'text-base',
  sm: 'text-sm',
  xs: 'text-xs',
}

export default function TshirtReferenceBadge({ reference, className = '', size = 'base' }: TshirtReferenceBadgeProps) {
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)

  async function handleCopy(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    await navigator.clipboard.writeText(reference)
    setCopied(true)
    showToast('Referencia copiada')
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copiar referencia"
      className={`inline-flex items-center gap-1 font-bold ${TEXT_SIZE[size]} text-gray-900 dark:text-gray-100 hover:text-black dark:hover:text-white transition ${className}`}
    >
      Referencia: <span className="font-mono">{reference}</span>
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  )
}
