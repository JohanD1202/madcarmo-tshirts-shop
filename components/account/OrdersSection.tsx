import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import type { MyOrderWithItems } from '@/types/database'
import { OrderStatusBadge } from '@/components/admin/OrderStatusBadges'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import VariantDisplay from '@/components/ui/VariantDisplay'

function OrderItemRow({ item }: { item: MyOrderWithItems['items'][number] }) {
  return (
    <div className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      {item.image_url ? (
        <Image
          src={item.image_url}
          alt={item.product_name}
          width={56}
          height={56}
          className="w-14 h-14 object-cover rounded-lg shrink-0"
        />
      ) : (
        <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
      )}

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.product_name}</p>
        <div className="mt-1">
          <VariantDisplay color={item.color} size={item.size} />
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">Cantidad: {item.quantity}</p>
      </div>

      <p className="text-sm font-bold shrink-0">{formatMoney(item.unit_price)}</p>
    </div>
  )
}

function OrderCard({
  order,
  href,
  footer,
}: {
  order: MyOrderWithItems
  href?: string
  footer?: ReactNode
}) {
  // Encabezado del pedido: enlace al detalle cuando se pasa `href` (Admin ->
  // Clientes reutiliza el detalle existente en /admin/pedidos/[id]); texto
  // plano en /mi-cuenta.
  const heading = href ? (
    <Link href={href} className="text-sm font-semibold hover:underline">
      Pedido {order.reference}
    </Link>
  ) : (
    <h3 className="text-sm font-semibold">Pedido {order.reference}</h3>
  )

  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          {heading}
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{formatOrderDate(order.created_at)}</p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <OrderStatusBadge status={order.status} />
        </div>
      </div>

      <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
        {order.items.map((item) => (
          <OrderItemRow key={item.id} item={item} />
        ))}
      </div>

      <div className="flex items-center justify-between pt-4 mt-1 border-t border-gray-100 dark:border-gray-800">
        <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Total</span>
        <span className="text-sm font-bold">{formatMoney(order.total)}</span>
      </div>

      {footer && <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">{footer}</div>}
    </div>
  )
}

type OrdersSectionProps = {
  orders: MyOrderWithItems[]
  // Personalizables para reutilizar la sección fuera de /mi-cuenta (Admin ->
  // Clientes -> perfil). Por defecto, el texto de siempre.
  title?: string
  emptyText?: string
  // Si se pasa, cada pedido enlaza a hrefBase + order.id (ej.
  // '/admin/pedidos/' -> detalle de pedido existente).
  hrefBase?: string
  // Contenido opcional al pie de cada card (ej. botón "Solicitar
  // devolución" en /mi-cuenta/pedidos). Devuelve null para no mostrar nada
  // en un pedido concreto.
  renderOrderFooter?: (order: MyOrderWithItems) => ReactNode
}

export default function OrdersSection({
  orders,
  title = 'Pedidos',
  emptyText = 'Aún no tienes pedidos.',
  hrefBase,
  renderOrderFooter,
}: OrdersSectionProps) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">{title}</h2>

      {orders.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{emptyText}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              href={hrefBase ? `${hrefBase}${order.id}` : undefined}
              footer={renderOrderFooter?.(order)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
