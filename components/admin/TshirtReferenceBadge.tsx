'use client'

import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'

type TshirtReferenceBadgeProps = {
  reference: string
  className?: string
}

// Referencia autogenerada por el sistema (ver
// supabase/migrations/20260730000000_tshirt_reference_auto_generation.sql):
// puramente de lectura en toda la UI, nunca un input. Solo permite copiarla
// al portapapeles — no hay ningún estado editable acá.
export default function TshirtReferenceBadge({ reference, className = '' }: TshirtReferenceBadgeProps) {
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
      className={`inline-flex items-center gap-1 font-mono hover:text-black transition ${className}`}
    >
      {reference}
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  )
}
