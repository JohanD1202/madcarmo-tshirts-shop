import Link from 'next/link'
import { Plus } from 'lucide-react'
import { getAdminCombosPage, getComboOrderRanks } from '@/lib/services/combos_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import type { ComboVisibilityFilter } from '@/lib/infrastructure/datasources/combos_datasource'
import AdminCombosFilterForm from '@/components/admin/AdminCombosFilterForm'
import ComboList from '@/components/admin/ComboList'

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

  return `/admin/combos?${params.toString()}`
}

// Mismo layout que AdminCamisetasPage/AdminGorrasPage — ver esos
// componentes para el razonamiento completo. Sin "carga masiva"
// (no pedido para Combos, a diferencia de Camisetas/Gorras).
export default async function AdminCombosPage({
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
  const visibility: ComboVisibilityFilter = visibilityRaw === 'visible' || visibilityRaw === 'hidden' ? visibilityRaw : 'all'
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: combos, total }, categories, genders, tags, tagCategoryIds, ranks] = await Promise.all([
    getAdminCombosPage(
      {
        search: q || undefined,
        categoryIds: categoryIds.length ? categoryIds : undefined,
        genderIds: genderIds.length ? genderIds : undefined,
        tagIds: tagIds.length ? tagIds : undefined,
        visibility,
      },
      { page, pageSize: PAGE_SIZE }
    ),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
    getComboOrderRanks(),
  ])

  const ranksById = Object.fromEntries(ranks)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = {
    q,
    category: categoryIds,
    gender: genderIds,
    tag: tagIds,
    visibility: visibility === 'all' ? '' : visibility,
  }
  const listHref = buildPageHref(currentParams, page)
  const fromParam = encodeURIComponent(listHref)

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Combos</h1>
        <Link
          href={`/admin/combos/nueva?from=${fromParam}`}
          aria-label="Nuevo combo"
          className="flex items-center gap-2 bg-black text-white p-2 sm:px-4 sm:py-2 rounded-lg text-sm hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          <span className="hidden sm:inline">Nuevo combo</span>
        </Link>
      </div>

      <AdminCombosFilterForm
        categories={filterCategoriesByProductType(categories, 'combo')}
        genders={genders}
        tags={filterTagsByProductType(tags, 'combo')}
        tagCategoryIds={tagCategoryIds}
        initialQuery={q}
        initialCategoryIds={categoryIds}
        initialGenderIds={genderIds}
        initialTagIds={tagIds}
        initialVisibility={visibility}
      />

      {combos.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay combos que coincidan con estos filtros
        </div>
      ) : (
        <>
          <ComboList
            combos={combos}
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
