'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import { updateTshirtSeoAction } from '@/lib/actions/admin_tshirts_actions'
import { updateCategorySeoAction } from '@/lib/actions/admin_categories_actions'
import { generateTshirtSeoText, generateCategorySeoText } from '@/lib/seo/seo_generator'
import SeoEditor, { type SeoSavePayload } from './SeoEditor'

type SeoManageButtonProps = {
  entityType: 'tshirt' | 'category'
  entityId: string
  name: string
  slug: string
  metaTitle: string | null
  metaDescription: string | null
  seoAuto: boolean
}

// Botón "Modificar SEO" reutilizado por el CRUD de camisetas y de
// categorías: solo decide qué server action y qué generador automático usar
// según `entityType`; toda la UI del panel vive en SeoEditor.
export default function SeoManageButton({
  entityType,
  entityId,
  name,
  slug,
  metaTitle,
  metaDescription,
  seoAuto,
}: SeoManageButtonProps) {
  const [open, setOpen] = useState(false)

  const isTshirt = entityType === 'tshirt'
  const generateAuto = isTshirt ? generateTshirtSeoText : generateCategorySeoText

  function handleSave(payload: SeoSavePayload) {
    return isTshirt ? updateTshirtSeoAction(entityId, payload) : updateCategorySeoAction(entityId, payload)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
      >
        <Search size={14} />
        Modificar SEO
      </button>

      <SeoEditor
        open={open}
        entityLabel={isTshirt ? 'camiseta' : 'colección'}
        name={name}
        initialSlug={slug}
        initialMetaTitle={metaTitle}
        initialMetaDescription={metaDescription}
        initialSeoAuto={seoAuto}
        generateAuto={generateAuto}
        onSave={handleSave}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
