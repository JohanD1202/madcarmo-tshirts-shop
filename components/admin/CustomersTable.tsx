import type { AdminCustomerListItem } from '@/types/database'

type CustomersTableProps = {
  customers: AdminCustomerListItem[]
}

// Mismo estilo de badge que OrderStatusBadges.tsx (rounded-full, texto
// xs) — solo dos estados posibles acá, así que se resuelve inline en vez
// de un archivo aparte.
function NewsletterBadge({ subscribed }: { subscribed: boolean }) {
  return (
    <span
      className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${
        subscribed
          ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400'
          : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
      }`}
    >
      {subscribed ? 'Suscrito' : 'No suscrito'}
    </span>
  )
}

// Listado de solo lectura (sin acciones ni selección múltiple) — mismo
// patrón responsive de dos bloques (tabla desktop / cards mobile) que
// OrdersTable.tsx. '—' para nombre/teléfono ausentes, igual convención que
// order.customer_name/customer_phone en esa misma tabla.
export default function CustomersTable({ customers }: CustomersTableProps) {
  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Nombre completo</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Correo</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Teléfono</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Newsletter</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((customer) => (
              <tr key={customer.id} className="border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition">
                <td className="px-6 py-4 max-w-[220px] truncate">{customer.full_name ?? '—'}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">{customer.email}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">{customer.phone ?? '—'}</td>
                <td className="px-6 py-4">
                  <NewsletterBadge subscribed={customer.newsletter_subscribed} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {customers.map((customer) => (
          <div key={customer.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-2">
            <p className="font-medium truncate">{customer.full_name ?? '—'}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">{customer.email}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">{customer.phone ?? '—'}</p>
            <div className="mt-1">
              <NewsletterBadge subscribed={customer.newsletter_subscribed} />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
