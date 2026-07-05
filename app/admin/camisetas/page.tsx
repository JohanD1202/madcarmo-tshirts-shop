import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Plus, Pencil } from 'lucide-react'

export default async function AdminCamisetasPage() {
  const supabase = await createClient()

  const { data: camisetas } = await supabase
    .from('tshirt')
    .select(`
      id,
      name,
      price,
      image (url, sequence)
    `)
    .order('created_at', { ascending: false })

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Camisetas</h1>
        <Link
          href="/admin/camisetas/nueva"
          className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          Nueva camiseta
        </Link>
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Foto</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Nombre</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Precio</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500"></th>
            </tr>
          </thead>
          <tbody>
            {camisetas?.map((camiseta) => (
              <tr key={camiseta.id} className="border-b last:border-0 hover:bg-gray-50 transition">
                <td className="px-6 py-4">
                  {camiseta.image[0] ? (
                    <img
                      src={camiseta.image[0].url}
                      alt={camiseta.name}
                      className="w-12 h-12 object-cover rounded-lg"
                    />
                  ) : (
                    <div className="w-12 h-12 bg-gray-100 rounded-lg" />
                  )}
                </td>
                <td className="px-6 py-4 font-medium">{camiseta.name}</td>
                <td className="px-6 py-4 text-gray-600">
                  ${camiseta.price.toLocaleString('es-CO')}
                </td>
                <td className="px-6 py-4">
                  <Link
                    href={`/admin/camisetas/${camiseta.id}`}
                    className="flex items-center gap-1 text-gray-500 hover:text-black transition"
                  >
                    <Pencil size={14} />
                    Editar
                  </Link>
                </td>
              </tr>
            ))}

            {camisetas?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-400">
                  No hay camisetas aún
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}