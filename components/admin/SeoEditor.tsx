'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { slugify } from '@/lib/utils/slugify'
import type { GeneratedSeoText } from '@/lib/seo/seo_generator'
import FormAlert from './FormAlert'
import SeoFields from './SeoFields'

export type SeoSavePayload = {
  slug: string
  metaTitle: string
  metaDescription: string
  seoAuto: boolean
}

type SeoEditorProps = {
  open: boolean
  entityLabel: string
  name: string
  initialSlug: string
  initialMetaTitle: string | null
  initialMetaDescription: string | null
  initialSeoAuto: boolean
  generateAuto: (name: string) => GeneratedSeoText
  onSave: (payload: SeoSavePayload) => Promise<{ error?: string; success?: string }>
  onClose: () => void
}

// Panel "Modificar SEO", reutilizado por camisetas y categorías (ver
// SeoManageButton). Mientras "SEO Automático" está activo, slug/meta title/
// meta description se recalculan en vivo a partir de `name` (mismo texto que
// generará el servidor); editar cualquiera de esos campos a mano lo apaga.
export default function SeoEditor({
  open,
  entityLabel,
  name,
  initialSlug,
  initialMetaTitle,
  initialMetaDescription,
  initialSeoAuto,
  generateAuto,
  onSave,
  onClose,
}: SeoEditorProps) {
  const router = useRouter()
  const [seoAuto, setSeoAuto] = useState(initialSeoAuto)
  const [slug, setSlug] = useState(initialSlug)
  const [metaTitle, setMetaTitle] = useState(initialMetaTitle ?? '')
  const [metaDescription, setMetaDescription] = useState(initialMetaDescription ?? '')
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  if (!open) return null

  function markManual() {
    if (seoAuto) setSeoAuto(false)
  }

  function handleToggleAuto(checked: boolean) {
    setSeoAuto(checked)
    if (checked) {
      const auto = generateAuto(name)
      setSlug(slugify(name))
      setMetaTitle(auto.metaTitle)
      setMetaDescription(auto.metaDescription)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    if (!seoAuto) {
      if (!slug.trim()) return setState({ error: 'El slug es requerido' })
      if (!metaTitle.trim()) return setState({ error: 'El meta title es requerido' })
      if (!metaDescription.trim()) return setState({ error: 'El meta description es requerido' })
    }

    startTransition(async () => {
      const result = await onSave({
        seoAuto,
        slug: slug.trim(),
        metaTitle: metaTitle.trim(),
        metaDescription: metaDescription.trim(),
      })
      setState(result)
      if (!result.error) {
        router.refresh()
        onClose()
      }
    })
  }

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg dark:shadow-black/40 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">SEO de la {entityLabel}</h2>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <FormAlert error={state.error} success={state.success} />

          <SeoFields
            seoAuto={seoAuto}
            slug={slug}
            metaTitle={metaTitle}
            metaDescription={metaDescription}
            onToggleAuto={handleToggleAuto}
            onSlugChange={(v) => { markManual(); setSlug(v) }}
            onMetaTitleChange={(v) => { markManual(); setMetaTitle(v) }}
            onMetaDescriptionChange={(v) => { markManual(); setMetaDescription(v) }}
          />

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isPending}
              className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
            >
              {isPending ? 'Guardando...' : 'Guardar SEO'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="border dark:border-gray-700 px-5 py-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
