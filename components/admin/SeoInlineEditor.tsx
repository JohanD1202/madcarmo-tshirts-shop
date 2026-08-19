'use client'

import type { SeoDraft } from '@/lib/hooks/useSeoDraft'
import SeoFields from './SeoFields'

type SeoInlineEditorProps = {
  value: SeoDraft
  onChange: (next: SeoDraft) => void
}

// Misma sección que el modal "Modificar SEO" (SeoEditor.tsx), pero embebida
// directamente en el formulario de creación en vez de en un diálogo aparte
// — no hay fila creada todavía para editar por separado, así que el
// borrador de SEO (ver useSeoDraft.ts, que también resuelve la
// regeneración en vivo mientras `seoAuto` sigue activo) viaja junto con el
// resto del formulario y se persiste recién al presionar "Guardar" (ver
// TshirtForm/CapForm/ComboForm), igual que el resto de las secciones nuevas
// de creación.
export default function SeoInlineEditor({ value, onChange }: SeoInlineEditorProps) {
  function markManual(patch: Partial<SeoDraft>) {
    onChange({ ...value, seoAuto: false, ...patch })
  }

  return (
    <SeoFields
      seoAuto={value.seoAuto}
      slug={value.slug}
      metaTitle={value.metaTitle}
      metaDescription={value.metaDescription}
      onToggleAuto={(checked) => onChange({ ...value, seoAuto: checked })}
      onSlugChange={(v) => markManual({ slug: v })}
      onMetaTitleChange={(v) => markManual({ metaTitle: v })}
      onMetaDescriptionChange={(v) => markManual({ metaDescription: v })}
    />
  )
}
