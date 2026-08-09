import Image from 'next/image'
import type { PublicOrderDetail } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { maskFullName, maskPhone, maskDocument, maskWithPrefix } from '@/lib/utils/mask_personal_data'
import { DELIVERY_METHOD_LABELS } from '@/lib/constants/order_status'
import { OrderStatusBadge } from '@/components/admin/OrderStatusBadges'
import VariantDisplay from '@/components/ui/VariantDisplay'

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border p-6 dark:bg-gray-900 dark:border-gray-800">
      <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-4">{title}</h2>
      {children}
    </div>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm mt-0.5">{value ?? '—'}</p>
    </div>
  )
}

export default function OrderTrackingResult({ order }: { order: PublicOrderDetail }) {
  const maskedDocumentNumber = maskDocument(order.recipient_document_number)
  const documentLine = [order.recipient_document_type, maskedDocumentNumber].filter(Boolean).join(' ')
  const deliveryMethodLabel = order.delivery_method ? DELIVERY_METHOD_LABELS[order.delivery_method] : null
  const hasDiscount = order.discount > 0
  const hasShippingCost = order.shipping_cost != null && order.shipping_cost > 0

  return (
    <div className="flex flex-col gap-6">
      <Card title="Información general">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Referencia" value={order.reference} />
          <div>
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-1">Estado</p>
            <OrderStatusBadge status={order.status} />
          </div>
          <Field label="Fecha de creación" value={`${formatOrderDate(order.created_at)} ${formatOrderTime(order.created_at)}`} />
          <Field label="Método de entrega" value={deliveryMethodLabel} />
        </div>
      </Card>

      <Card title="Destinatario">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Nombre" value={maskFullName(order.recipient_name)} />
          {documentLine && <Field label="Documento" value={documentLine} />}
          <Field label="Teléfono" value={maskPhone(order.shipping_phone)} />
          <Field label="Barrio / Conjunto" value={maskWithPrefix(order.shipping_neighborhood)} />
          <Field label="Municipio" value={order.shipping_city} />
          <Field label="Departamento" value={order.shipping_department} />
        </div>
      </Card>

      <Card title="Productos">
        <div className="flex flex-col divide-y dark:divide-gray-800">
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
              {item.image_url ? (
                <Image
                  src={item.image_url}
                  alt={item.product_name ?? 'Producto'}
                  width={56}
                  height={56}
                  className="w-14 h-14 object-cover rounded-lg shrink-0"
                />
              ) : (
                <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
              )}

              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{item.product_name ?? 'Producto eliminado'}</p>
                <div className="mt-1">
                  <VariantDisplay color={item.color} size={item.size} />
                </div>
              </div>

              <div className="text-sm text-gray-600 dark:text-gray-400 text-right shrink-0">
                <p>{item.quantity} × <span className="font-bold">{formatMoney(item.unit_price)}</span></p>
                <p className="font-bold text-black dark:text-gray-100">{formatMoney(item.quantity * item.unit_price)}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Resumen">
        <div className="flex flex-col gap-2 max-w-xs ml-auto text-sm">
          <div className="flex items-center justify-between">
            <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
            <span className="font-bold">{formatMoney(order.subtotal)}</span>
          </div>
          {hasDiscount && (
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Descuento</span>
              <span className="font-bold">-{formatMoney(order.discount)}</span>
            </div>
          )}
          {hasShippingCost && (
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Costo de envío</span>
              <span className="font-bold">{formatMoney(order.shipping_cost as number)}</span>
            </div>
          )}
          <div className="flex items-center justify-between pt-2 border-t dark:border-gray-800 font-bold text-black dark:text-gray-100">
            <span>Total</span>
            <span>{formatMoney(order.total)}</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
