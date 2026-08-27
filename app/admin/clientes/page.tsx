import Link from 'next/link'
import { getAdminCustomersPage } from '@/lib/services/admin_customers_service'
import AdminCustomersFilterForm from '@/components/admin/AdminCustomersFilterForm'
import CustomersTable from '@/components/admin/CustomersTable'
import {
  CUSTOMER_FILTER_LABELS,
  IMPLEMENTED_CUSTOMER_FILTER_KEYS,
  parseCustomerFilters,
  serializeCustomerFilters,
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

  // Sin el parámetro `f` (primera visita) se muestran por defecto todas las
  // categorías con lógica implementada, para que Admin -> Clientes no salga
  // vacío de entrada. Con `f` presente, mandan los checkboxes del usuario.
  const filters = typeof sp.f === 'string'
    ? parseCustomerFilters(sp.f)
    : [...IMPLEMENTED_CUSTOMER_FILTER_KEYS]

  const { items: customers, total, pendingFilters, noQueryRun } = await getAdminCustomersPage(
    { search: q || undefined, filters },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, f: serializeCustomerFilters(filters) }
  const pendingLabels = pendingFilters.map((key) => CUSTOMER_FILTER_LABELS[key])

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Clientes</h1>
      </div>

      <AdminCustomersFilterForm initialQuery={q} initialFilters={filters} />

      {pendingLabels.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          {pendingLabels.length === 1
            ? `El filtro «${pendingLabels[0]}» todavía no está implementado y no se aplicó.`
            : `Estos filtros todavía no están implementados y no se aplicaron: ${pendingLabels.map((label) => `«${label}»`).join(', ')}.`}
          {!noQueryRun && ' Los resultados de abajo corresponden a las demás categorías seleccionadas.'}
        </div>
      )}

      {noQueryRun ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {pendingFilters.length > 0
            ? 'Selecciona al menos una categoría disponible y presiona «Filtrar».'
            : 'Selecciona al menos un filtro y presiona «Filtrar».'}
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
