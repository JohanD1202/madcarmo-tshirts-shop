import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import { createClient } from '@/lib/supabase/server'
import { getReturnableOrderItems } from '@/lib/services/return_service'
import { getAddressesByProfile } from '@/lib/services/addresses_service'
import { isOrderReturnEligible } from '@/lib/returns/return_eligibility'
import {
  RETRACTO_WINDOW_BUSINESS_DAYS,
  WARRANTY_WINDOW_CALENDAR_DAYS,
} from '@/lib/returns/return_policy'
import type { OrderStatus } from '@/types/database'
import ReturnRequestWizard from '@/components/returns/ReturnRequestWizard'

export default async function NuevaDevolucionPage({
  searchParams,
}: {
  searchParams: Promise<{ pedido?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) return null

  const { pedido: orderId } = await searchParams

  const backLink = (
    <Link
      href="/mi-cuenta/pedidos"
      className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
    >
      <ArrowLeft size={14} />
      Volver a mis pedidos
    </Link>
  )

  if (!orderId) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-8">
        {backLink}
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Elige un pedido entregado desde <strong>Pedidos</strong> y pulsa «Solicitar devolución».
        </p>
      </div>
    )
  }

  // Pedido del usuario (RLS "customer sees own orders" ya restringe esto).
  const supabase = await createClient()
  const { data: order } = await supabase
    .from('orders')
    .select(
      'reference, status, delivered_at, shipping_address, shipping_city, shipping_department'
    )
    .eq('id', orderId)
    .eq('profile_id', user.id)
    .maybeSingle()

  const notEligible = (message: string) => (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-8">
      {backLink}
      <p className="text-sm text-gray-600 dark:text-gray-400">{message}</p>
    </div>
  )

  if (!order) return notEligible('No encontramos este pedido en tu cuenta.')
  if (
    !isOrderReturnEligible(
      order.status as OrderStatus,
      order.delivered_at as string | null
    )
  ) {
    return notEligible(
      order.status === 'delivered'
        ? `El plazo para solicitar la devolución de este pedido ya venció (retracto: ${RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega; garantía: ${WARRANTY_WINDOW_CALENDAR_DAYS} días).`
        : 'Solo puedes solicitar la devolución de un pedido entregado.'
    )
  }

  const [items, addresses] = await Promise.all([
    getReturnableOrderItems(orderId),
    getAddressesByProfile(user.id),
  ])

  // Dirección de recogida por defecto: la de ENVÍO del pedido (como ya ocurre
  // en Checkout con la dirección predeterminada); si el pedido no la tiene,
  // la dirección predeterminada de la cuenta.
  const defaultAddress = addresses.find((a) => a.is_default) ?? addresses[0] ?? null
  const defaultPickup =
    (order.shipping_address as string | null)?.trim()
      ? {
          address: order.shipping_address as string,
          city: order.shipping_city as string,
          department: order.shipping_department as string,
        }
      : defaultAddress
        ? {
            address: defaultAddress.address,
            city: defaultAddress.city,
            department: defaultAddress.department,
          }
        : null

  return (
    <div className="flex flex-col gap-4">
      <div>
        {backLink}
        <h2 className="text-lg font-semibold">Solicitar devolución</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          Pedido {order.reference}
        </p>
      </div>

      <ReturnRequestWizard
        orderId={orderId}
        orderReference={(order.reference as string | null) ?? null}
        userId={user.id}
        items={items}
        deliveredAt={(order.delivered_at as string | null) ?? null}
        defaultPickup={defaultPickup}
      />
    </div>
  )
}
