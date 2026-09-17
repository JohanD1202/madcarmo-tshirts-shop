import Link from 'next/link'
import { getAdminStockProductsPage, getLowStockThreshold } from '@/lib/services/stock_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import {
  ADMIN_STOCK_AVAILABILITY_VALUES,
  ADMIN_STOCK_PRODUCT_TYPE_VALUES,
} from '@/lib/constants/inventory_movements'
import type {
  AdminStockAvailabilityFilter,
  AdminStockProductTypeFilter,
} from '@/types/database'
import AdminStockFilterForm from '@/components/admin/AdminStockFilterForm'
import AdminStockToolbar from '@/components/admin/AdminStockToolbar'
import LowStockThresholdForm from '@/components/admin/LowStockThresholdForm'
import StockTable from '@/components/admin/StockTable'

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

  return `/admin/stock?${params.toString()}`
}

export default async function AdminStockPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const availabilityRaw = typeof sp.availability === 'string' ? sp.availability : ''
  const availability: AdminStockAvailabilityFilter = ADMIN_STOCK_AVAILABILITY_VALUES.includes(
    availabilityRaw as AdminStockAvailabilityFilter
  )
    ? (availabilityRaw as AdminStockAvailabilityFilter)
    : 'all'
  const productTypeRaw = typeof sp.product_type === 'string' ? sp.product_type : ''
  const productType: AdminStockProductTypeFilter = ADMIN_STOCK_PRODUCT_TYPE_VALUES.includes(
    productTypeRaw as AdminStockProductTypeFilter
  )
    ? (productTypeRaw as AdminStockProductTypeFilter)
    : 'all'
  const madeToOrder = sp.made_to_order === '1'
  const onlySale = sp.sale === '1'
  const categoryIds = toArray(sp.category)
  const genderIds = toArray(sp.gender)
  const tagIds = toArray(sp.tag)
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: rows, total }, lowStockThreshold, categories, genders, tags, tagCategoryIds] = await Promise.all([
    getAdminStockProductsPage(
      {
        search: q || undefined,
        availability,
        productType,
        categoryIds: categoryIds.length ? categoryIds : undefined,
        genderIds: genderIds.length ? genderIds : undefined,
        tagIds: tagIds.length ? tagIds : undefined,
        madeToOrder: madeToOrder || undefined,
        onlySale: onlySale || undefined,
      },
      { page, pageSize: PAGE_SIZE }
    ),
    getLowStockThreshold(),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = {
    q,
    availability: availability === 'all' ? '' : availability,
    product_type: productType === 'all' ? '' : productType,
    made_to_order: madeToOrder ? '1' : '',
    sale: onlySale ? '1' : '',
    category: categoryIds,
    gender: genderIds,
    tag: tagIds,
  }
  const hasActiveFilters =
    Boolean(q) ||
    availability !== 'all' ||
    productType !== 'all' ||
    madeToOrder ||
    onlySale ||
    categoryIds.length > 0 ||
    genderIds.length > 0 ||
    tagIds.length > 0

  // Mismos filtros que currentParams (sin `page`), serializados para
  // /admin/stock/pdf — mismo criterio exacto que exportParams en
  // app/admin/clientes/page.tsx: "Descargar en PDF" exporta EXACTAMENTE lo
  // que la vista actual está filtrando, no el catálogo completo sin filtrar.
  const exportParams = new URLSearchParams()
  if (q) exportParams.set('q', q)
  if (availability !== 'all') exportParams.set('availability', availability)
  if (productType !== 'all') exportParams.set('product_type', productType)
  if (madeToOrder) exportParams.set('made_to_order', '1')
  if (onlySale) exportParams.set('sale', '1')
  categoryIds.forEach((id) => exportParams.append('category', id))
  genderIds.forEach((id) => exportParams.append('gender', id))
  tagIds.forEach((id) => exportParams.append('tag', id))

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-8">
        <h1 className="text-2xl font-semibold">Stock</h1>
        <AdminStockToolbar total={total} exportQuery={exportParams.toString()} />
      </div>

      <LowStockThresholdForm initialThreshold={lowStockThreshold} />

      <AdminStockFilterForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        initialQuery={q}
        initialAvailability={availability}
        initialProductType={productType}
        initialMadeToOrder={madeToOrder}
        initialOnlySale={onlySale}
        initialCategoryIds={categoryIds}
        initialGenderIds={genderIds}
        initialTagIds={tagIds}
      />

      {rows.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {hasActiveFilters ? 'No hay productos que coincidan con estos filtros' : 'Todavía no hay camisetas, gorras ni combos'}
        </div>
      ) : (
        <>
          <StockTable rows={rows} />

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
