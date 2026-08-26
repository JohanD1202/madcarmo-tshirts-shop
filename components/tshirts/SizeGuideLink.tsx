'use client'

import { useState } from 'react'
import { getSizeGuideDisplayKind } from '@/lib/tshirts/size_guide_kind'
import SizeGuideModal from './SizeGuideModal'

type SizeGuideLinkProps = {
  // Slugs de género del producto (product.genders, ver types/database.ts) —
  // decide qué guía corresponde y si el enlace debe mostrarse (ver
  // getSizeGuideDisplayKind: null para "niños" o sin género reconocido).
  genderSlugs: string[]
}

// Enlace "Guía de Tallas" debajo del selector de Talla (ver
// ProductPurchasePanel.tsx) — solo se renderiza en productos de Hombre,
// Mujer o Unisex; los de Niños quedan preparados pero ocultos hasta que se
// active el requisito.
export default function SizeGuideLink({ genderSlugs }: SizeGuideLinkProps) {
  const [open, setOpen] = useState(false)
  const kind = getSizeGuideDisplayKind(genderSlugs)

  if (!kind) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 self-start text-sm text-gray-600 underline underline-offset-2 transition hover:text-black dark:text-gray-400 dark:hover:text-white"
      >
        Guía de Tallas
      </button>

      <SizeGuideModal open={open} onClose={() => setOpen(false)} kind={kind} />
    </>
  )
}
