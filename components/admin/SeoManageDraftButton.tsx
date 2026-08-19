'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import type { SeoDraft } from '@/lib/hooks/useSeoDraft'
import type { GeneratedSeoText } from '@/lib/seo/seo_generator'
import SeoEditor, { type SeoSavePayload } from './SeoEditor'

type SeoManageDraftButtonProps = {
  entityLabel: string
  name: string
  value: SeoDraft
  onChange: (next: SeoDraft) => void
  generateAuto: (name: string) => GeneratedSeoText
}

// Mismo botón/diálogo "Modificar SEO" que ya usa la edición (ver
// SeoManageButton.tsx), pero para creación: acá todavía no existe una fila
// para persistir vía Server Action, así que "Guardar SEO" solo actualiza el
// borrador en memoria (seoDraft, ver useSeoDraft.ts) — recién se persiste
// junto con el resto del formulario al enviar "Crear ...". Reutiliza
// SeoEditor sin tocar su lógica: los campos de SEO quedan ocultos por
// defecto en el formulario de creación (ver TshirtForm/CapForm/ComboForm) y
// solo se muestran al abrir este diálogo.
export default function SeoManageDraftButton({ entityLabel, name, value, onChange, generateAuto }: SeoManageDraftButtonProps) {
  const [open, setOpen] = useState(false)

  async function handleSave(payload: SeoSavePayload) {
    onChange(payload)
    return { success: 'SEO actualizado' }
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
        entityLabel={entityLabel}
        name={name}
        initialSlug={value.slug}
        initialMetaTitle={value.metaTitle}
        initialMetaDescription={value.metaDescription}
        initialSeoAuto={value.seoAuto}
        generateAuto={generateAuto}
        onSave={handleSave}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
