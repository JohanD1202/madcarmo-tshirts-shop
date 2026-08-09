import Link from 'next/link'
import { getAdminOrdersPage } from '@/lib/services/orders_service'
import { ORDER_STATUS_VALUES, PAYMENT_STATUS_VALUES } from '@/lib/constants/order_status'
import type { OrderStatus, OrderPaymentStatus } from '@/types/database'
import AdminOrdersFilterForm from '@/components/admin/AdminOrdersFilterForm'
import OrdersTable from '@/components/admin/OrdersTable'

const PAGE_SIZE = 20

function buildPageHref(current: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (value) params.set(key, value)
  }
  params.set('page', String(page))

  return `/admin/pedidos?${params.toString()}`
}

export default async function AdminPedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const statusRaw = typeof sp.status === 'string' ? sp.status : ''
  const status: OrderStatus | '' = ORDER_STATUS_VALUES.includes(statusRaw as OrderStatus) ? (statusRaw as OrderStatus) : ''
  const paymentStatusRaw = typeof sp.payment_status === 'string' ? sp.payment_status : ''
  const paymentStatus: OrderPaymentStatus | '' = PAYMENT_STATUS_VALUES.includes(paymentStatusRaw as OrderPaymentStatus)
    ? (paymentStatusRaw as OrderPaymentStatus)
    : ''
  const page = Math.max(1, Number(sp.page) || 1)

  const { items: orders, total } = await getAdminOrdersPage(
    { search: q || undefined, status: status || undefined, paymentStatus: paymentStatus || undefined },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = { q, status, payment_status: paymentStatus }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Pedidos</h1>
      </div>

      <AdminOrdersFilterForm initialQuery={q} initialStatus={status} initialPaymentStatus={paymentStatus} />

      {orders.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {q || status || paymentStatus
            ? 'No hay pedidos que coincidan con estos filtros'
            : 'Todavía no hay pedidos registrados'}
        </div>
      ) : (
        <>
          <OrdersTable orders={orders} />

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
