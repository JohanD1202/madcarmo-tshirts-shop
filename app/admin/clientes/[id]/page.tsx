import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import {
  getAdminCustomerDetail,
  getAdminCustomerOrders,
  getAdminCustomerAbandonedCarts,
} from '@/lib/services/admin_customer_detail_service'
import { getActivePqrsfByCustomer } from '@/lib/services/pqrsf_service'
import { USER_ROLE_LABELS } from '@/lib/constants/user_roles'
import { formatOrderDate } from '@/lib/utils/format_date'
import OrdersSection from '@/components/account/OrdersSection'
import AdminCustomerQuickActions from '@/components/admin/AdminCustomerQuickActions'
import AdminCustomerAbandonedCartsSection from '@/components/admin/AdminCustomerAbandonedCartsSection'
import AdminCustomerPqrsfSection from '@/components/admin/AdminCustomerPqrsfSection'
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
  const [orders, abandonedCarts, activePqrsf] = await Promise.all([
    getAdminCustomerOrders(identityOpts),
    getAdminCustomerAbandonedCarts(identityOpts),
    getActivePqrsfByCustomer(identityOpts),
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

      {/* PQRS activas del cliente (FASE 11) — reutiliza el detalle de
          /admin/pqrsf/[id] para ver/gestionar cada solicitud. */}
      <AdminCustomerPqrsfSection items={activePqrsf} />

      {/* Carrito actual — desde la Fase 2 el contenido del carrito activo SÍ
          se persiste server-side (public.carts / public.cart_items), pero el
          visor para consultarlo desde el panel es trabajo de una fase
          posterior. Hasta entonces, el primer rastro visible acá sigue
          siendo el intento de pago («Carritos abandonados»). */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
        <h2 className="text-lg font-semibold mb-1">Carrito actual</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Todavía no disponible en el panel. El carrito activo del cliente ya se guarda en el
          servidor, pero la vista para consultarlo llega en una fase posterior. El primer rastro
          de una intención de compra que sí puedes ver aquí es el intento de pago, abajo en
          «Carritos abandonados».
        </p>
      </div>

      {/* Carritos abandonados — misma definición que el filtro y el envío a MailerLite. */}
      <AdminCustomerAbandonedCartsSection carts={abandonedCarts} />
    </div>
  )
}
