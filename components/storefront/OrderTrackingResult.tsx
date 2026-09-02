import type { PublicOrderDetail } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { maskEmail, maskFullName, maskPhone, maskDocument, maskDocumentMiddle, maskWithPrefix } from '@/lib/utils/mask_personal_data'
import { DELIVERY_METHOD_LABELS } from '@/lib/constants/order_status'
import { OrderStatusBadge } from '@/components/admin/OrderStatusBadges'
import OrderItemRow from '@/components/admin/OrderItemRow'
import DownloadTrackingPdfButton from '@/components/storefront/DownloadTrackingPdfButton'

function Card({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border p-6 dark:bg-gray-900 dark:border-gray-800">
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">{title}</h2>
        {actions}
      </div>
      {children}
    </div>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      {/* break-words: ningún valor (el correo es el caso real, pero cubre
          cualquier otro dato largo sin espacios) puede desbordar su celda
          del grid — sin esto, una palabra sin espacios se sale del ancho de
          columna en vez de partirse, rompiendo el layout/el responsive. */}
      <p className="text-sm mt-0.5 break-words">{value ?? '—'}</p>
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
      <Card title="Información general" actions={<DownloadTrackingPdfButton order={order} />}>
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

      {/* Card "Cliente" (comprador) — mismo criterio de enmascarado que ya
          usa la Card "Destinatario" de más abajo (mask_personal_data.ts):
          maskFullName y maskPhone (mismo helper que el teléfono del
          destinatario — primeros 3 + últimos 2 dígitos visibles, medio
          oculto, ver requisito "deben mostrarse también los 2 últimos
          números") y maskDocumentMiddle (primeros 4 + últimos 2, medio
          oculto — a diferencia de maskDocument, que solo revela los
          últimos 4, usado para el documento del destinatario). El correo
          se muestra completo a propósito (ver requisito "el correo
          electrónico sí puede mostrarse completo"), en su propia fila de
          ancho completo (no comparte columna con el resto) para que nunca
          le falte espacio horizontal — ver requisito "dar más espacio
          horizontal al campo del correo". Solo la representación visual
          cambia: el dato en sí sigue viajando completo desde
          get_order_tracking hasta acá (ver PublicOrderDetail), nunca se
          altera cómo se almacena ni lo que ve el administrador (Admin →
          Pedidos sigue mostrando customer_name/email/document/phone tal
          cual, sin este enmascarado). */}
      <Card title="Cliente">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Field label="Nombre" value={maskFullName(order.customer_name)} />
          <Field label="Teléfono" value={maskPhone(order.customer_phone)} />
          <Field label="Documento" value={maskDocumentMiddle(order.customer_document)} />
        </div>
        <div className="grid grid-cols-1 gap-4 mt-4">
          <Field label="Correo electrónico" value={maskEmail(order.customer_email)} />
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
            <OrderItemRow key={item.id} item={item} />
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
