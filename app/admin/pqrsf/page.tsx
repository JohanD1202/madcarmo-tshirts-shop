import Link from 'next/link'
import { getAdminPqrsfPage } from '@/lib/services/pqrsf_service'
import { PQRSF_STATUS_VALUES } from '@/lib/pqrsf/pqrsf_constants'
import { PQRSF_DEADLINE_FILTER_VALUES, type PqrsfDeadlineFilter } from '@/lib/pqrsf/pqrsf_deadline'
import type { PqrsfStatus } from '@/types/database'
import AdminPqrsfFilterForm from '@/components/admin/AdminPqrsfFilterForm'
import PqrsfTable from '@/components/admin/PqrsfTable'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
  }
  params.set('page', String(page))
  return `/admin/pqrsf?${params.toString()}`
}

// Autorización: proxy.ts (middleware /admin/*) ya restringe todo /admin a
// profiles.role = 'admin', igual que /admin/pedidos. Las lecturas usan el
// cliente de sesión y la policy RLS "admin manages all pqrsf".
export default async function AdminPqrsfPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const statusRaw = typeof sp.status === 'string' ? sp.status : ''
  const status: PqrsfStatus | '' = PQRSF_STATUS_VALUES.includes(statusRaw as PqrsfStatus)
    ? (statusRaw as PqrsfStatus)
    : ''
  const plazoRaw = typeof sp.plazo === 'string' ? sp.plazo : ''
  const plazo: PqrsfDeadlineFilter | '' = PQRSF_DEADLINE_FILTER_VALUES.includes(plazoRaw as PqrsfDeadlineFilter)
    ? (plazoRaw as PqrsfDeadlineFilter)
    : ''
  const page = Math.max(1, Number(sp.page) || 1)

  const { items, total } = await getAdminPqrsfPage(
    { search: q || undefined, status: status || undefined, plazo: plazo || undefined },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, status, plazo }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">PQRSF</h1>
      </div>

      <AdminPqrsfFilterForm initialQuery={q} initialStatus={status} initialPlazo={plazo} />

      {items.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {q || status || plazo
            ? 'No hay solicitudes que coincidan con estos filtros'
            : 'Todavía no hay solicitudes PQRSF registradas'}
        </div>
      ) : (
        <>
          <PqrsfTable items={items} />

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
                <Link
                  key={pageNumber}
                  href={buildPageHref(currentParams, pageNumber)}
                  className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm transition ${
                    pageNumber === page
                      ? 'bg-black text-white'
                      : 'border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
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
