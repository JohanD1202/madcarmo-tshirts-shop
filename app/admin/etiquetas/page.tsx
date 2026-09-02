import Link from 'next/link'
import { Plus } from 'lucide-react'
import { getTagsWithCounts } from '@/lib/services/tags_service'
import TagList from '@/components/admin/TagList'

export default async function AdminEtiquetasPage() {
  const tags = await getTagsWithCounts()

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Etiquetas</h1>
        <Link
          href="/admin/etiquetas/nueva"
          aria-label="Nueva etiqueta"
          className="flex items-center gap-2 bg-black text-white p-2 sm:px-4 sm:py-2 rounded-lg text-sm hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          <span className="hidden sm:inline">Nueva etiqueta</span>
        </Link>
      </div>

      <TagList tags={tags} />
    </div>
  )
}
