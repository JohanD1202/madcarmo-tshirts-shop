import Link from 'next/link'
import { Layers, Plus } from 'lucide-react'
import { getAdminTshirtsPage, getTshirtOrderRanks } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import type { TshirtVisibilityFilter } from '@/lib/infrastructure/datasources/tshirts_datasource'
import AdminTshirtsFilterForm from '@/components/admin/AdminTshirtsFilterForm'
import AdminMobileActionsFab from '@/components/admin/AdminMobileActionsFab'
import TshirtList from '@/components/admin/TshirtList'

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
  const madeToOrder = sp.made_to_order === '1'
  const sale = sp.sale === '1'
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: camisetas, total }, categories, genders, tags, tagCategoryIds, ranks] = await Promise.all([
    getAdminTshirtsPage(
      {
        search: q || undefined,
        categoryIds: categoryIds.length ? categoryIds : undefined,
        genderIds: genderIds.length ? genderIds : undefined,
        tagIds: tagIds.length ? tagIds : undefined,
        visibility,
        madeToOrder: madeToOrder || undefined,
        sale,
      },
      { page, pageSize: PAGE_SIZE }
    ),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
    getTshirtOrderRanks(),
  ])

  const ranksById = Object.fromEntries(ranks)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = {
    q,
    category: categoryIds,
    gender: genderIds,
    tag: tagIds,
    visibility: visibility === 'all' ? '' : visibility,
    made_to_order: madeToOrder ? '1' : '',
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
        <div className="hidden md:flex items-center gap-3">
          <Link
            href={`/admin/camisetas/carga-masiva?from=${fromParam}`}
            className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:border-black dark:hover:border-gray-300 transition"
          >
            <Layers size={16} />
            Carga masiva
          </Link>
          <Link
            href={`/admin/camisetas/nueva?from=${fromParam}`}
            className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
          >
            <Plus size={16} />
            Nueva camiseta
          </Link>
        </div>
      </div>

      <AdminMobileActionsFab
        actions={[
          { href: `/admin/camisetas/carga-masiva?from=${fromParam}`, label: 'Carga masiva', icon: 'layers' },
          { href: `/admin/camisetas/nueva?from=${fromParam}`, label: 'Nueva camiseta', icon: 'plus' },
        ]}
      />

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
        initialMadeToOrder={madeToOrder}
        initialSale={sale}
      />

      {camisetas.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay camisetas que coincidan con estos filtros
        </div>
      ) : (
        <>
          <TshirtList
            tshirts={camisetas}
            ranksById={ranksById}
            totalCount={ranks.size}
            fromParam={fromParam}
          />

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
                <Link
                  key={pageNumber}
                  href={buildPageHref(currentParams, pageNumber)}
                  className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm transition ${
                    pageNumber === page ? 'bg-black text-white' : 'border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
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
