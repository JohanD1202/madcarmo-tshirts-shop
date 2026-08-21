import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getAdminOrder } from '@/lib/services/orders_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { formatPaymentProvider } from '@/lib/utils/format_payment_provider'
import { PAYMENT_STATUS_LABELS } from '@/lib/constants/order_status'
import OrderStatusManager from '@/components/admin/OrderStatusManager'
import DownloadOrderPdfButton from '@/components/admin/DownloadOrderPdfButton'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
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

export default async function AdminPedidoDetallePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/pedidos')

  const order = await getAdminOrder(id)
  if (!order) notFound()

  const documentLine = [order.recipient_document_type, order.recipient_document_number].filter(Boolean).join(' ')

  return (
    <div className="max-w-4xl flex flex-col gap-6">
      <div>
        <Link
          href={returnTo}
          className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a la lista
        </Link>

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Pedido {order.reference}</h1>
            <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">
              {formatOrderDate(order.created_at)} · {formatOrderTime(order.created_at)}
            </p>
          </div>
          <DownloadOrderPdfButton order={order} />
        </div>
      </div>

      <Section title="Información general">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Referencia" value={order.reference} />
          <Field label="Fecha" value={`${formatOrderDate(order.created_at)} ${formatOrderTime(order.created_at)}`} />
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-1">Estado</p>
            <OrderStatusManager orderId={order.id} reference={order.reference} status={order.status} />
          </div>
          <Field label="Subtotal" value={<span className="font-bold">{formatMoney(order.subtotal)}</span>} />
          <Field label="Descuento" value={<span className="font-bold">{formatMoney(order.discount)}</span>} />
          {order.newsletter_discount > 0 && (
            <Field
              label={`Descuento Newsletter${order.newsletter_discount_percentage != null ? ` (${order.newsletter_discount_percentage}%)` : ''}`}
              value={<span className="font-bold">{formatMoney(order.newsletter_discount)}</span>}
            />
          )}
          <Field label="Envío" value={<span className="font-bold">{formatMoney(order.shipping_cost)}</span>} />
          <Field label="Total" value={<span className="font-bold">{formatMoney(order.total)}</span>} />
        </div>
      </Section>

      <Section title="Productos">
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
                {item.product_reference && (
                  <TshirtReferenceBadge reference={item.product_reference} className="mt-0.5" />
                )}
                <div className="mt-1.5">
                  <VariantDisplay color={item.color} size={item.size} displaySize="md" />
                </div>

                {item.product_type === 'combo' && item.combo && (
                  <div className="mt-2 flex flex-col gap-2 text-sm text-gray-600 dark:text-gray-400">
                    {item.combo.tshirtItems.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {/* text-base font-bold: mismo tamaño que "Talla: X" del
                            item principal (VariantDisplay displaySize="md", ver
                            LABEL_TEXT.md más abajo) — pedido explícito, no un
                            valor arbitrario. */}
                        <span className="text-base font-bold text-gray-900 dark:text-gray-100">Camisetas:</span>
                        {item.combo.tshirtItems.map((tshirtItem) => (
                          <p key={tshirtItem.id}>
                            {tshirtItem.quantity} {tshirtItem.name} (Referencia: {tshirtItem.reference})
                            {tshirtItem.color && (
                              <VariantDisplay color={tshirtItem.color} swatchOnly className="ml-1.5" />
                            )}
                          </p>
                        ))}
                      </div>
                    )}

                    {item.combo.capItems.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <span className="text-base font-bold text-gray-900 dark:text-gray-100">Gorras:</span>
                        {item.combo.capItems.map((capItem) => (
                          <p key={capItem.id}>
                            {capItem.quantity} {capItem.name} (Referencia: {capItem.reference})
                            <VariantDisplay color={capItem.color} colorHex={capItem.color_hex} swatchOnly className="ml-1.5" />
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="text-sm text-gray-600 dark:text-gray-400 text-right shrink-0">
                <p>{item.quantity} × <span className="font-bold">{formatMoney(item.unit_price)}</span></p>
                <p className="font-bold text-black dark:text-gray-100">{formatMoney(item.quantity * item.unit_price)}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Section title="Información del cliente">
          <div className="flex flex-col gap-3">
            <Field label="Nombre" value={order.customer_name} />
            <Field label="Correo electrónico" value={order.customer_email} />
            <Field label="Documento" value={order.customer_document} />
            <Field label="Teléfono" value={order.customer_phone} />
          </div>
        </Section>

        <Section title="Información del destinatario">
          <div className="flex flex-col gap-3">
            <Field label="Nombre" value={order.recipient_name} />
            <Field label="Documento" value={documentLine || null} />
            <Field label="Teléfono" value={order.shipping_phone} />
          </div>
        </Section>
      </div>

      <Section title="Dirección de envío">
        {order.delivery_method === 'pickup' ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Este pedido es para recoger en tienda — no tiene dirección de envío.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Field label="Dirección" value={order.shipping_address} />
            <Field label="Barrio / Conjunto" value={order.shipping_neighborhood} />
            <Field label="Municipio" value={order.shipping_city} />
            <Field label="Departamento" value={order.shipping_department} />
            <Field label="Complemento" value={order.shipping_complement} />
          </div>
        )}
        {order.shipping_notes && (
          <div className="mt-4">
            <Field label="Notas" value={order.shipping_notes} />
          </div>
        )}
        {(order.tracking_number || order.carrier_info) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t dark:border-gray-800">
            <Field label="Número de guía" value={order.tracking_number} />
            <div className="col-span-2 sm:col-span-3">
              <p className="text-xs text-gray-400 dark:text-gray-500">Transportadora / seguimiento</p>
              <p className="text-sm mt-0.5 whitespace-pre-line">{order.carrier_info ?? '—'}</p>
            </div>
          </div>
        )}
      </Section>

      <Section title="Pago">
        {order.payment ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Field label="Estado" value={PAYMENT_STATUS_LABELS[order.payment.status]} />
            <Field label="Proveedor" value={formatPaymentProvider(order.payment.provider)} />
            <Field label="Monto" value={<span className="font-bold">{formatMoney(order.payment.amount)}</span>} />
            <Field label="Moneda" value={order.payment.currency} />
            {order.payment.method && <Field label="Método" value={order.payment.method} />}
            {order.payment.payment_method_detail && (
              <Field label="Detalle del método" value={order.payment.payment_method_detail} />
            )}
            {order.payment.provider_transaction_id && (
              <Field label="ID de transacción" value={order.payment.provider_transaction_id} />
            )}
            {order.payment.external_reference && (
              <Field label="Referencia externa" value={order.payment.external_reference} />
            )}
            {order.payment.checkout_session_id && (
              <Field label="Sesión de checkout" value={order.payment.checkout_session_id} />
            )}
            {order.payment.failure_reason && <Field label="Motivo del fallo" value={order.payment.failure_reason} />}
            {order.payment.provider_fee != null && (
              <Field label="Comisión del proveedor" value={<span className="font-bold">{formatMoney(order.payment.provider_fee)}</span>} />
            )}
            {order.payment.net_amount != null && (
              <Field label="Monto neto" value={<span className="font-bold">{formatMoney(order.payment.net_amount)}</span>} />
            )}
            {order.payment.payment_date && (
              <Field
                label="Fecha de pago"
                value={`${formatOrderDate(order.payment.payment_date)} ${formatOrderTime(order.payment.payment_date)}`}
              />
            )}
            {order.payment.refunded_at && (
              <Field
                label="Reembolsado"
                value={`${formatOrderDate(order.payment.refunded_at)} ${formatOrderTime(order.payment.refunded_at)}`}
              />
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-400 dark:text-gray-500">Este pedido no tiene información de pago registrada.</p>
        )}
      </Section>
    </div>
  )
}
