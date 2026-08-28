import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import {
  getAdminCustomerDetail,
  getAdminCustomerOrders,
  getAdminCustomerAbandonedCarts,
} from '@/lib/services/admin_customer_detail_service'
import { USER_ROLE_LABELS } from '@/lib/constants/user_roles'
import { formatOrderDate } from '@/lib/utils/format_date'
import OrdersSection from '@/components/account/OrdersSection'
import AdminCustomerQuickActions from '@/components/admin/AdminCustomerQuickActions'
import AdminCustomerAbandonedCartsSection from '@/components/admin/AdminCustomerAbandonedCartsSection'
import CustomerRoleControl from '@/components/admin/CustomerRoleControl'

// Node runtime: getAdminCustomerDetail usa el cliente service_role (auth.users
// + payment_attempts, ambos inaccesibles vía PostgREST normal).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type PageProps = {
  params: Promise<{ id: string }>
}

// Autorización: proxy.ts (middleware /admin/*) ya restringe todo /admin a
// profiles.role = 'admin', igual que el listado y /admin/pedidos/[id].

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm mt-0.5 break-words">{value ?? '—'}</p>
    </div>
  )
}

export default async function AdminCustomerDetailPage({ params }: PageProps) {
  const { id } = await params
  const rawId = decodeURIComponent(id)

  const customer = await getAdminCustomerDetail(rawId)
  if (!customer) notFound()

  const identityOpts = { profileId: customer.profileId, email: customer.email }
  const [orders, abandonedCarts] = await Promise.all([
    getAdminCustomerOrders(identityOpts),
    getAdminCustomerAbandonedCarts(identityOpts),
  ])

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/clientes"
        className="inline-flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition w-fit"
      >
        <ArrowLeft size={16} />
        Volver a Clientes
      </Link>

      {/* Cabecera / datos del cliente + acciones rápidas */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 sm:p-8 flex flex-col gap-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold">{customer.fullName ?? 'Cliente sin nombre'}</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {customer.kind === 'account' ? 'Usuario con cuenta' : 'Contacto sin cuenta'}
            </p>
          </div>
          {customer.role && customer.profileId && (
            <CustomerRoleControl userId={customer.profileId} currentRole={customer.role} />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Correo" value={customer.email} />
          <Field label="Teléfono" value={customer.phone} />
          <Field label="Rol" value={customer.role ? USER_ROLE_LABELS[customer.role] : '—'} />
          <Field label="Newsletter" value={customer.newsletterSubscribed ? 'Suscrito' : 'No suscrito'} />
          {customer.createdAt && (
            <Field label="Alta" value={formatOrderDate(customer.createdAt)} />
          )}
        </div>

        <div>
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">Acciones rápidas</p>
          <AdminCustomerQuickActions email={customer.email} phone={customer.phone} />
        </div>
      </div>

      {/* Historial de compras — reutiliza OrdersSection de /mi-cuenta, con
          enlace al detalle de pedido existente (/admin/pedidos/[id]). */}
      <OrdersSection
        orders={orders}
        title="Historial de compras"
        emptyText="Este cliente no tiene pedidos."
        hrefBase="/admin/pedidos/"
      />

      {/* Carrito actual — NO disponible: el carrito de Madcarmo es 100%
          client-side (localStorage/sessionStorage, ver lib/cart/cart_storage.ts).
          No hay tabla ni sesión server-side que consultar. */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
        <h2 className="text-lg font-semibold mb-1">Carrito actual</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No disponible. El carrito de Madcarmo se guarda solo en el navegador del cliente
          (localStorage / sessionStorage) — no se persiste en el servidor, así que no puede
          consultarse desde el panel. El primer rastro server-side de una intención de compra es
          el intento de pago, que se muestra abajo en «Carritos abandonados».
        </p>
      </div>

      {/* Carritos abandonados — misma definición que el filtro y el envío a MailerLite. */}
      <AdminCustomerAbandonedCartsSection carts={abandonedCarts} />
    </div>
  )
}
