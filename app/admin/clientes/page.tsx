import Link from 'next/link'
import { getAdminCustomersPage } from '@/lib/services/admin_customers_service'
import AdminCustomersFilterForm from '@/components/admin/AdminCustomersFilterForm'
import AdminCustomersToolbar from '@/components/admin/AdminCustomersToolbar'
import CustomersTable from '@/components/admin/CustomersTable'
import {
  parseCustomerFilters,
  serializeCustomerFilters,
  SHOW_ALL_FILTER_KEY,
} from '@/lib/constants/customer_filters'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
  }
  params.set('page', String(page))

  return `/admin/clientes?${params.toString()}`
}

// Autorización: proxy.ts (middleware) ya redirige fuera de cualquier
// /admin/* a quien no tenga profiles.role = 'admin' — mismo criterio que
// el resto de páginas de solo lectura del panel (ver app/admin/pedidos/page.tsx,
// que tampoco repite un requireAdmin() propio). Los datos en sí (nombre,
// correo, teléfono, estado del Newsletter) solo se leen con
// createAdminClient() dentro de getAdminCustomersPage -> admin_list_customers
// (RPC restringida a service_role) — la service_role key nunca llega a
// este Server Component ni al navegador.
export default async function AdminClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const page = Math.max(1, Number(sp.page) || 1)

  // Sin el parámetro `f` (primera visita) se muestra "Mostrar Todos": el
  // universo completo de clientes. Con `f` presente, mandan los checkboxes
  // del usuario (parseCustomerFilters ya aplica la invariante de show_all).
  const filters = typeof sp.f === 'string' ? parseCustomerFilters(sp.f) : [SHOW_ALL_FILTER_KEY]

  const { items: customers, total, noQueryRun } = await getAdminCustomersPage(
    { search: q || undefined, filters },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const serializedFilters = serializeCustomerFilters(filters)
  const currentParams = { q, f: serializedFilters }

  const exportParams = new URLSearchParams()
  if (q) exportParams.set('q', q)
  if (serializedFilters) exportParams.set('f', serializedFilters)

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-8">
        <h1 className="text-2xl font-semibold">Clientes</h1>
        <AdminCustomersToolbar total={total} exportQuery={exportParams.toString()} />
      </div>

      <AdminCustomersFilterForm initialQuery={q} initialFilters={filters} />

      {noQueryRun ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          Selecciona al menos un filtro y presiona «Filtrar».
        </div>
      ) : customers.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {q ? 'No hay clientes que coincidan con estos filtros' : 'Todavía no hay clientes en estas categorías'}
        </div>
      ) : (
        <>
          <CustomersTable customers={customers} />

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
