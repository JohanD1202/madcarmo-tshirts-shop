import Link from 'next/link'
import { Plus, Pencil } from 'lucide-react'
import { getTagsWithCounts } from '@/lib/services/tags_service'
import DeleteTagButton from '@/components/admin/DeleteTagButton'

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

      {tags.length === 0 ? (
        <div className="bg-white rounded-2xl border px-6 py-12 text-center text-gray-400">
          No hay etiquetas aún
        </div>
      ) : (
        <div className="bg-white rounded-2xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50">
              <tr>
                <th className="text-left px-6 py-4 font-medium text-gray-500">Orden</th>
                <th className="text-left px-6 py-4 font-medium text-gray-500">Nombre</th>
                <th className="text-left px-6 py-4 font-medium text-gray-500">Slug</th>
                <th className="text-left px-6 py-4 font-medium text-gray-500">Camisetas</th>
                <th className="text-left px-6 py-4 font-medium text-gray-500">Creada</th>
                <th className="text-right px-6 py-4 font-medium text-gray-500">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {tags.map((tag) => (
                <tr key={tag.id} className="border-b last:border-0 hover:bg-gray-50 transition">
                  <td className="px-6 py-4 text-gray-600">{tag.display_order}</td>
                  <td className="px-6 py-4 font-medium">{tag.name}</td>
                  <td className="px-6 py-4 text-gray-500">{tag.slug}</td>
                  <td className="px-6 py-4 text-gray-600">{tag.tshirt_count ?? 0}</td>
                  <td className="px-6 py-4 text-gray-500">
                    {new Date(tag.created_at).toLocaleDateString('es-CO')}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-4">
                      <Link
                        href={`/admin/etiquetas/${tag.id}`}
                        className="flex items-center gap-1 text-gray-500 hover:text-black transition"
                      >
                        <Pencil size={14} />
                        Editar
                      </Link>
                      <DeleteTagButton id={tag.id} name={tag.name} tshirtCount={tag.tshirt_count ?? 0} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
