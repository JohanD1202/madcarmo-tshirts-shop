import Image from 'next/image'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import type { AdminCustomerCurrentCart } from '@/lib/services/admin_customer_detail_service'

// Sección "Carrito actual" del perfil de cliente: carrito persistente
// status = 'active' de la cuenta (public.carts / public.cart_items), de solo
// lectura. Precios = precios ACTUALES del catálogo (el carrito no guarda
// snapshots); el importe final lo resuelve prepare_wompi_payment en el
// checkout, por eso no se muestra envío ni código de descuento.

type Props = {
  // false = contacto sin cuenta: no existe carrito persistente asociado.
  hasAccount: boolean
  cart: AdminCustomerCurrentCart | null
}

export default function AdminCustomerCurrentCartSection({ hasAccount, cart }: Props) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-1">Carrito actual</h2>

      {!hasAccount ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Este cliente no tiene un carrito asociado.</p>
      ) : !cart || (cart.items.length === 0 && cart.unavailableCount === 0) ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Este cliente no tiene productos actualmente en su carrito.
        </p>
      ) : (
        <>
          <div className="mb-4 mt-3">
            <p className="text-xs text-gray-400 dark:text-gray-500">Última actividad</p>
            <p className="text-sm font-medium">{formatOrderDate(cart.lastActivityAt)}</p>
          </div>

          {cart.unavailableCount > 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-900/30 rounded-lg px-3 py-2 mb-4">
              {cart.unavailableCount} producto(s) del carrito ya no están disponibles en el catálogo.
            </p>
          )}

          {cart.items.length > 0 && (
            <>
              <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
                {cart.items.map((item) => (
                  <div
                    key={`${item.productType}-${item.productId}-${item.variantId}-${item.size}`}
                    className="flex items-center gap-4 py-3 last:pb-0"
                  >
                    {item.image ? (
                      <Image
                        src={item.image}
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
                        {[item.reference, [item.color, item.size].filter(Boolean).join(' · ')]
                          .filter(Boolean)
                          .join(' — ') || '—'}
                      </p>
                      <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
                        {item.quantity} × {formatMoney(item.price)}
                        {item.originalPrice > item.price && (
                          <span className="ml-2 text-xs text-gray-400 line-through">
                            {formatMoney(item.originalPrice)}
                          </span>
                        )}
                        {item.stock <= 0 ? (
                          <span className="ml-2 text-xs text-red-600 dark:text-red-400">Sin stock</span>
                        ) : item.lowStock ? (
                          <span className="ml-2 text-xs text-amber-600 dark:text-amber-400">Stock bajo</span>
                        ) : null}
                      </p>
                    </div>
                    <p className="text-sm font-bold shrink-0">{formatMoney(item.price * item.quantity)}</p>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-4 mt-1 border-t border-gray-100 dark:border-gray-800">
                <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Total actual</span>
                <span className="text-sm font-bold">{formatMoney(cart.totals.total)}</span>
              </div>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                Los precios mostrados corresponden a los precios actuales del catálogo. El importe final se
                calcula en el checkout.
              </p>
            </>
          )}
        </>
      )}
    </div>
  )
}
