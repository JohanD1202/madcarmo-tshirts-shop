import Link from 'next/link'
import Image from 'next/image'
import { Plus, Pencil } from 'lucide-react'
import { getAdminTshirtsPage } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import type { TshirtVisibilityFilter } from '@/lib/infrastructure/datasources/tshirts_datasource'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import AdminTshirtsFilterForm from '@/components/admin/AdminTshirtsFilterForm'

const PAGE_SIZE = 20

function toArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

function buildPageHref(current: Record<string, string | string[] | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (Array.isArray(value)) {
      value.forEach((v) => params.append(key, v))
    } else if (value) {
      params.set(key, value)
    }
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
  const categoryIds = toArray(sp.category)
  const genderIds = toArray(sp.gender)
  const tagIds = toArray(sp.tag)
  const visibilityRaw = typeof sp.visibility === 'string' ? sp.visibility : ''
  const visibility: TshirtVisibilityFilter = visibilityRaw === 'visible' || visibilityRaw === 'hidden' ? visibilityRaw : 'all'
  const sale = sp.sale === '1'
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: camisetas, total }, categories, genders, tags, tagCategoryIds] = await Promise.all([
    getAdminTshirtsPage(
      {
        search: q || undefined,
        categoryIds: categoryIds.length ? categoryIds : undefined,
        genderIds: genderIds.length ? genderIds : undefined,
        tagIds: tagIds.length ? tagIds : undefined,
        visibility,
        sale,
      },
      { page, pageSize: PAGE_SIZE }
    ),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = {
    q,
    category: categoryIds,
    gender: genderIds,
    tag: tagIds,
    visibility: visibility === 'all' ? '' : visibility,
    sale: sale ? '1' : '',
  }
  // URL exacta del listado con los filtros y la página actuales — se
  // propaga como ?from= a "Nueva camiseta"/"Editar" para poder volver acá
  // con el mismo estado tras crear/editar (ver TshirtForm, admin_tshirts_actions.ts).
  const listHref = buildPageHref(currentParams, page)
  const fromParam = encodeURIComponent(listHref)

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Camisetas</h1>
        <Link
          href={`/admin/camisetas/nueva?from=${fromParam}`}
          className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          Nueva camiseta
        </Link>
      </div>

      <AdminTshirtsFilterForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        initialQuery={q}
        initialCategoryIds={categoryIds}
        initialGenderIds={genderIds}
        initialTagIds={tagIds}
        initialVisibility={visibility}
        initialSale={sale}
      />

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
                          href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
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
                      href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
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
