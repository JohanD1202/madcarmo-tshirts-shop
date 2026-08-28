import Image from 'next/image'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'
import type { AdminCustomerAbandonedCart } from '@/lib/services/admin_customer_detail_service'

// Sección "Carritos abandonados" del perfil de cliente. Reutiliza la MISMA
// definición de abandono que admin_list_customers /
// list_abandoned_cart_attempts_for_mailerlite (payment_attempts sin
// order_id, status != approved/stock_conflict) y la misma ventana
// (ABANDONED_CART_STALE_AFTER_HOURS). `isStale` = ya pasó la ventana; los
// más recientes se muestran como "en proceso".

function Chip({ children, tone }: { children: React.ReactNode; tone: 'gray' | 'amber' | 'green' | 'blue' }) {
  const tones = {
    gray: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    green: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
    blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  }
  return <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${tones[tone]}`}>{children}</span>
}

function CartCard({ cart }: { cart: AdminCustomerAbandonedCart }) {
  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <p className="text-xs text-gray-400 dark:text-gray-500">Última actividad</p>
          <p className="text-sm font-medium">{formatOrderDate(cart.updatedAt)}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <Chip tone={cart.isStale ? 'amber' : 'gray'}>
            {cart.isStale ? 'Abandonado' : 'En proceso'}
          </Chip>
          <Chip tone="gray">Pago: {cart.status}</Chip>
          {cart.sentToMailerLite && (
            <Chip tone="blue">
              MailerLite{cart.mailerliteSentAt ? ` · ${formatOrderDate(cart.mailerliteSentAt)}` : ''}
            </Chip>
          )}
          {cart.recovered && <Chip tone="green">Recuperado</Chip>}
        </div>
      </div>

      <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
        {cart.items.map((item, i) => (
          <div key={`${cart.paymentAttemptId}-${i}`} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
            {item.imageUrl ? (
              <Image
                src={item.imageUrl}
                alt={item.name}
                width={56}
                height={56}
                className="w-14 h-14 object-cover rounded-lg shrink-0"
              />
            ) : (
              <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{item.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {[item.color, item.size].filter(Boolean).join(' · ') || '—'}
              </p>
              <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
                {item.quantity} × {formatMoney(item.unitPrice)}
              </p>
            </div>
            <p className="text-sm font-bold shrink-0">{formatMoney(item.unitPrice * item.quantity)}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pt-4 mt-1 border-t border-gray-100 dark:border-gray-800">
        <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Total del carrito</span>
        <span className="text-sm font-bold">{formatMoney(cart.total)}</span>
      </div>
    </div>
  )
}

export default function AdminCustomerAbandonedCartsSection({ carts }: { carts: AdminCustomerAbandonedCart[] }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-1">Carritos abandonados</h2>
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-6">
        Intentos de pago sin pedido asociado. Se consideran «abandonados» tras {ABANDONED_CART_STALE_AFTER_HOURS} h
        sin actividad (misma definición que el filtro «Carrito abandonado» y el envío a MailerLite).
      </p>

      {carts.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Este cliente no tiene carritos abandonados.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {carts.map((cart) => (
            <CartCard key={cart.paymentAttemptId} cart={cart} />
          ))}
        </div>
      )}
    </div>
  )
}
