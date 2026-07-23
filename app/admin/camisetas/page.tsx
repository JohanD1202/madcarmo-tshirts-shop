import Link from 'next/link'
import Image from 'next/image'
import { Plus, Pencil } from 'lucide-react'
import { getTshirts } from '@/lib/services/tshirts_service'
import DeleteProductButton from '@/components/admin/DeleteProductButton'

export default async function AdminCamisetasPage() {
  const camisetas = await getTshirts()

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

      {camisetas.length === 0 ? (
        <div className="bg-white rounded-2xl border px-6 py-12 text-center text-gray-400">
          No hay camisetas aún
        </div>
      ) : (
        <>
          {/* Tabla — desktop */}
          <div className="hidden md:block bg-white rounded-2xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="border-b bg-gray-50">
                <tr>
                  <th className="text-left px-6 py-4 font-medium text-gray-500">Foto</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500">Nombre</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500">Precio</th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {camisetas.map((camiseta) => (
                  <tr key={camiseta.id} className="border-b last:border-0 hover:bg-gray-50 transition">
                    <td className="px-6 py-4">
                      {camiseta.image[0] ? (
                        <Image
                          src={camiseta.image[0].url}
                          alt={camiseta.name}
                          width={48}
                          height={48}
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
                      <div className="flex items-center justify-end gap-4">
                        <Link
                          href={`/admin/camisetas/${camiseta.id}`}
                          className="flex items-center gap-1 text-gray-500 hover:text-black transition"
                        >
                          <Pencil size={14} />
                          Editar
                        </Link>
                        <DeleteProductButton id={camiseta.id} name={camiseta.name} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — mobile */}
          <div className="md:hidden flex flex-col gap-4">
            {camisetas.map((camiseta) => (
              <div key={camiseta.id} className="bg-white rounded-2xl border p-4 flex gap-4">
                {camiseta.image[0] ? (
                  <Image
                    src={camiseta.image[0].url}
                    alt={camiseta.name}
                    width={64}
                    height={64}
                    className="w-16 h-16 object-cover rounded-lg shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 bg-gray-100 rounded-lg shrink-0" />
                )}

                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{camiseta.name}</p>
                  <p className="text-gray-600 text-sm mt-1">
                    ${camiseta.price.toLocaleString('es-CO')}
                  </p>

                  <div className="flex items-center gap-4 mt-3">
                    <Link
                      href={`/admin/camisetas/${camiseta.id}`}
                      className="flex items-center gap-1 text-sm text-gray-500 hover:text-black transition"
                    >
                      <Pencil size={14} />
                      Editar
                    </Link>
                    <DeleteProductButton id={camiseta.id} name={camiseta.name} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
