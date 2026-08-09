'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { slugify } from '@/lib/utils/slugify'
import type { GeneratedSeoText } from '@/lib/seo/seo_generator'
import FormAlert from './FormAlert'

const META_TITLE_RECOMMENDED_MAX = 60
const META_DESCRIPTION_RECOMMENDED_MAX = 155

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

function CharCounter({ length, recommendedMax }: { length: number; recommendedMax: number }) {
  return (
    <span className={`text-xs ${length > recommendedMax ? 'text-amber-600 dark:text-amber-500' : 'text-gray-400 dark:text-gray-500'}`}>
      {length}/{recommendedMax} recomendado
    </span>
  )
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

          <label className="flex items-center justify-between gap-3 bg-gray-50 dark:bg-gray-800 rounded-lg px-4 py-3 cursor-pointer">
            <span className="text-sm">
              <span className="font-medium">SEO Automático</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Genera slug, meta title y meta description desde el nombre.
              </span>
            </span>
            <input
              type="checkbox"
              checked={seoAuto}
              onChange={(e) => handleToggleAuto(e.target.checked)}
              className="w-5 h-5 rounded shrink-0"
            />
          </label>

          <div>
            <label className="block text-sm font-medium mb-2">Slug (URL)</label>
            <input
              type="text"
              value={slug}
              onChange={(e) => { markManual(); setSlug(e.target.value) }}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium">Meta title</label>
              <CharCounter length={metaTitle.length} recommendedMax={META_TITLE_RECOMMENDED_MAX} />
            </div>
            <input
              type="text"
              value={metaTitle}
              onChange={(e) => { markManual(); setMetaTitle(e.target.value) }}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium">Meta description</label>
              <CharCounter length={metaDescription.length} recommendedMax={META_DESCRIPTION_RECOMMENDED_MAX} />
            </div>
            <textarea
              value={metaDescription}
              onChange={(e) => { markManual(); setMetaDescription(e.target.value) }}
              rows={3}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
            />
          </div>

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
