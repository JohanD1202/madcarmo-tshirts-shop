import Link from 'next/link'
import { getAdminStockPage, getLowStockThreshold } from '@/lib/services/stock_service'
import { ADMIN_STOCK_AVAILABILITY_VALUES } from '@/lib/constants/inventory_movements'
import type { AdminStockAvailabilityFilter } from '@/types/database'
import AdminStockFilterForm from '@/components/admin/AdminStockFilterForm'
import LowStockThresholdForm from '@/components/admin/LowStockThresholdForm'
import StockTable from '@/components/admin/StockTable'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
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
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: rows, total }, lowStockThreshold] = await Promise.all([
    getAdminStockPage({ search: q || undefined, availability }, { page, pageSize: PAGE_SIZE }),
    getLowStockThreshold(),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, availability: availability === 'all' ? '' : availability }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Stock</h1>
      </div>

      <LowStockThresholdForm initialThreshold={lowStockThreshold} />

      <AdminStockFilterForm initialQuery={q} initialAvailability={availability} />

      {rows.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {q || availability !== 'all' ? 'No hay variantes que coincidan con estos filtros' : 'Todavía no hay camisetas con variantes'}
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
