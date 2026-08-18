'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import { updateTshirtSeoAction } from '@/lib/actions/admin_tshirts_actions'
import { updateCategorySeoAction } from '@/lib/actions/admin_categories_actions'
import { updateCapSeoAction } from '@/lib/actions/admin_caps_actions'
import { updateComboSeoAction } from '@/lib/actions/admin_combos_actions'
import { generateTshirtSeoText, generateCategorySeoText, generateCapSeoText, generateComboSeoText } from '@/lib/seo/seo_generator'
import SeoEditor, { type SeoSavePayload } from './SeoEditor'

type SeoManageButtonProps = {
  entityType: 'tshirt' | 'category' | 'cap' | 'combo'
  entityId: string
  name: string
  slug: string
  metaTitle: string | null
  metaDescription: string | null
  seoAuto: boolean
}

const ENTITY_LABELS: Record<SeoManageButtonProps['entityType'], string> = {
  tshirt: 'camiseta',
  category: 'colección',
  cap: 'gorra',
  combo: 'combo',
}

const GENERATORS: Record<SeoManageButtonProps['entityType'], (name: string) => ReturnType<typeof generateTshirtSeoText>> = {
  tshirt: generateTshirtSeoText,
  category: generateCategorySeoText,
  cap: generateCapSeoText,
  combo: generateComboSeoText,
}

const SAVE_ACTIONS: Record<SeoManageButtonProps['entityType'], (id: string, payload: SeoSavePayload) => Promise<{ error?: string; success?: string }>> = {
  tshirt: updateTshirtSeoAction,
  category: updateCategorySeoAction,
  cap: updateCapSeoAction,
  combo: updateComboSeoAction,
}

// Botón "Modificar SEO" reutilizado por el CRUD de camisetas, categorías y
// gorras: solo decide qué server action y qué generador automático usar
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

  function handleSave(payload: SeoSavePayload) {
    return SAVE_ACTIONS[entityType](entityId, payload)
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
        entityLabel={ENTITY_LABELS[entityType]}
        name={name}
        initialSlug={slug}
        initialMetaTitle={metaTitle}
        initialMetaDescription={metaDescription}
        initialSeoAuto={seoAuto}
        generateAuto={GENERATORS[entityType]}
        onSave={handleSave}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
