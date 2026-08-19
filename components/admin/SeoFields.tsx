'use client'

const META_TITLE_RECOMMENDED_MAX = 60
const META_DESCRIPTION_RECOMMENDED_MAX = 155

type SeoFieldsProps = {
  seoAuto: boolean
  slug: string
  metaTitle: string
  metaDescription: string
  onToggleAuto: (checked: boolean) => void
  onSlugChange: (value: string) => void
  onMetaTitleChange: (value: string) => void
  onMetaDescriptionChange: (value: string) => void
}

function CharCounter({ length, recommendedMax }: { length: number; recommendedMax: number }) {
  return (
    <span className={`text-xs ${length > recommendedMax ? 'text-amber-600 dark:text-amber-500' : 'text-gray-400 dark:text-gray-500'}`}>
      {length}/{recommendedMax} recomendado
    </span>
  )
}

// Bloque de campos "SEO Automático" + slug + meta title + meta description,
// extraído de SeoEditor.tsx (el modal "Modificar SEO" de edición) para que
// el formulario de creación (ver SeoInlineEditor.tsx) pueda mostrar
// exactamente los mismos campos, sin diálogo, en la misma pantalla — cero
// lógica propia acá, solo presentación; el estado y el toggle "¿quedó en
// automático o se volvió manual?" viven en cada consumidor (SeoEditor o
// useSeoDraft).
export default function SeoFields({
  seoAuto,
  slug,
  metaTitle,
  metaDescription,
  onToggleAuto,
  onSlugChange,
  onMetaTitleChange,
  onMetaDescriptionChange,
}: SeoFieldsProps) {
  return (
    <>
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
          onChange={(e) => onToggleAuto(e.target.checked)}
          className="w-5 h-5 rounded shrink-0"
        />
      </label>

      <div>
        <label className="block text-sm font-medium mb-2">Slug (URL)</label>
        <input
          type="text"
          value={slug}
          onChange={(e) => onSlugChange(e.target.value)}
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
          onChange={(e) => onMetaTitleChange(e.target.value)}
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
          onChange={(e) => onMetaDescriptionChange(e.target.value)}
          rows={3}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>
    </>
  )
}
