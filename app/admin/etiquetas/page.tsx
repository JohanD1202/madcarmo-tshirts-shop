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
          className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          Nueva etiqueta
        </Link>
      </div>

      <TagList tags={tags} />
    </div>
  )
}
