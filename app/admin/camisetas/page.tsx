import Link from 'next/link'
import Image from 'next/image'
import { Plus, Pencil } from 'lucide-react'
import { getAdminTshirtsPage } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { GENDER_OPTIONS, isGender } from '@/lib/constants/gender'
import type { TshirtVisibilityFilter } from '@/lib/infrastructure/datasources/tshirts_datasource'
import DeleteProductButton from '@/components/admin/DeleteProductButton'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
  }
  params.set('page', String(page))

  return `/admin/camisetas?${params.toString()}`
}

export default async function AdminCamisetasPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const category = typeof sp.category === 'string' ? sp.category : ''
  const genderRaw = typeof sp.gender === 'string' ? sp.gender : ''
  const gender = isGender(genderRaw) ? genderRaw : undefined
  const visibilityRaw = typeof sp.visibility === 'string' ? sp.visibility : ''
  const visibility: TshirtVisibilityFilter = visibilityRaw === 'visible' || visibilityRaw === 'hidden' ? visibilityRaw : 'all'
  const sale = sp.sale === '1'
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: camisetas, total }, categories] = await Promise.all([
    getAdminTshirtsPage(
      { search: q || undefined, categoryId: category || undefined, gender, visibility, sale },
      { page, pageSize: PAGE_SIZE }
    ),
    getCategories(),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, category, gender, visibility: visibility === 'all' ? '' : visibility, sale: sale ? '1' : '' }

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

      <form className="bg-white rounded-2xl border p-4 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Buscar por nombre..."
          className="border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black lg:col-span-2"
        />
        <select name="category" defaultValue={category} className="border rounded-lg px-3 py-2 text-sm bg-white">
          <option value="">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select name="gender" defaultValue={gender ?? ''} className="border rounded-lg px-3 py-2 text-sm bg-white">
          <option value="">Todos los géneros</option>
          {GENDER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <select name="visibility" defaultValue={visibility} className="border rounded-lg px-3 py-2 text-sm bg-white">
          <option value="all">Visibles y ocultas</option>
          <option value="visible">Solo visibles</option>
          <option value="hidden">Solo ocultas</option>
        </select>
        <label className="flex items-center gap-2 text-sm px-1">
          <input type="checkbox" name="sale" value="1" defaultChecked={sale} className="rounded" />
          Solo en Sale
        </label>
        <button type="submit" className="border rounded-lg px-4 py-2 text-sm hover:bg-gray-50 transition lg:col-start-5">
          Filtrar
        </button>
      </form>

      {camisetas.length === 0 ? (
        <div className="bg-white rounded-2xl border px-6 py-12 text-center text-gray-400">
          No hay camisetas que coincidan con estos filtros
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
                  <th className="text-left px-6 py-4 font-medium text-gray-500">Estado</th>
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
                      {camiseta.is_visible ? (
                        <span className="text-xs px-2 py-1 rounded-full bg-green-50 text-green-700">Visible</span>
                      ) : (
                        <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-500">Oculta</span>
                      )}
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

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
                <Link
                  key={pageNumber}
                  href={buildPageHref(currentParams, pageNumber)}
                  className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm transition ${
                    pageNumber === page ? 'bg-black text-white' : 'border hover:bg-gray-50'
                  }`}
                >
                  {pageNumber}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
