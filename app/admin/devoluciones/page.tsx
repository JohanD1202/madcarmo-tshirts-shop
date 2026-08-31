import Link from 'next/link'
import { getAdminReturnsPage } from '@/lib/services/return_service'
import { RETURN_STATUS_VALUES } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'
import AdminReturnsFilterForm from '@/components/admin/AdminReturnsFilterForm'
import ReturnsTable from '@/components/admin/ReturnsTable'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
  }
  params.set('page', String(page))
  return `/admin/devoluciones?${params.toString()}`
}

// Autorización: proxy.ts (middleware /admin/*) ya restringe todo /admin a
// profiles.role = 'admin'. Las lecturas usan el cliente de sesión y la
// policy RLS "admin manages all returns".
export default async function AdminReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const statusRaw = typeof sp.status === 'string' ? sp.status : ''
  const status: ReturnStatus | '' = RETURN_STATUS_VALUES.includes(statusRaw as ReturnStatus)
    ? (statusRaw as ReturnStatus)
    : ''
  const page = Math.max(1, Number(sp.page) || 1)

  const { items, total } = await getAdminReturnsPage(
    { search: q || undefined, status: status || undefined },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, status }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Devoluciones</h1>
      </div>

      <AdminReturnsFilterForm initialQuery={q} initialStatus={status} />

      {items.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {q || status
            ? 'No hay devoluciones que coincidan con estos filtros'
            : 'Todavía no hay solicitudes de devolución registradas'}
        </div>
      ) : (
        <>
          <ReturnsTable items={items} />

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
