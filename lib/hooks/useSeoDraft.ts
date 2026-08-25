import { useEffect, useState } from 'react'
import { slugify } from '@/lib/utils/slugify'
import type { GeneratedSeoText } from '@/lib/seo/seo_generator'

export type SeoDraft = {
  seoAuto: boolean
  slug: string
  metaTitle: string
  metaDescription: string
}

// Borrador de SEO para el formulario de creación (ver SeoManageDraftButton.tsx,
// que expone estos campos recién al abrir "Modificar SEO") — mientras
// `seoAuto` sigue activo, se recalcula en vivo a partir de `name` cada vez
// que cambia (a diferencia de SeoEditor.tsx, el modal de edición, donde
// `name` ya está fijo y solo se recalcula al reactivar el toggle). Tocar
// slug/meta title/meta description a mano dentro del diálogo apaga
// `seoAuto`, con lo que este efecto deja de pisar lo que el admin ya
// escribió.
export function useSeoDraft(name: string, generateAuto: (name: string) => GeneratedSeoText): [SeoDraft, (next: SeoDraft) => void] {
  const [draft, setDraft] = useState<SeoDraft>({ seoAuto: true, slug: '', metaTitle: '', metaDescription: '' })

  useEffect(() => {
    if (!draft.seoAuto) return
    const auto = generateAuto(name)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza el borrador con `name` (una prop externa, no derivable en el render porque el toggle seoAuto debe poder "congelar" el último valor calculado) — mismo patrón documentado en la guía de React para "adjusting state when a prop changes".
    setDraft({ seoAuto: true, slug: slugify(name), metaTitle: auto.metaTitle, metaDescription: auto.metaDescription })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe recalcular por cambios de `name` o al reactivar seoAuto, no por `generateAuto` (estable por tipo de producto, pero no memoizado por el caller).
  }, [name, draft.seoAuto])

  return [draft, setDraft]
}
