import Link from 'next/link'
import type { AdminCustomerListItem } from '@/types/database'
import CustomerRoleControl from './CustomerRoleControl'

// La `id` de una fila puede ser un UUID (cuenta) o un email (contacto sin
// cuenta) — se codifica para el segmento de ruta y la página lo decodifica.
function customerHref(id: string): string {
  return `/admin/clientes/${encodeURIComponent(id)}`
}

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

// La columna "Rol" solo es interactiva para filas que SON un usuario de
// Auth (tienen profiles.role). Los suscriptores del Newsletter sin cuenta
// (role === null) no tienen rol -> "—", igual convención que teléfono.
function RoleCell({ customer }: { customer: AdminCustomerListItem }) {
  if (!customer.role) return <span className="text-gray-400 dark:text-gray-500">—</span>
  return <CustomerRoleControl userId={customer.id} currentRole={customer.role} />
}

// Listado con una única acción por fila (cambiar rol, vía ConfirmDialog) —
// mismo patrón responsive de dos bloques (tabla desktop / cards mobile)
// que OrdersTable.tsx. '—' para nombre/teléfono ausentes.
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
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Rol</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Newsletter</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((customer) => (
              <tr
                key={customer.id}
                className="relative border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition cursor-pointer"
              >
                <td className="px-6 py-4 max-w-[220px] truncate font-medium">
                  {/* Enlace "estirado" a toda la fila (mismo patrón que
                      OrdersTable): la celda de Rol se pone por encima con
                      z-10 para que su botón capture sus propios clics. */}
                  <Link
                    href={customerHref(customer.id)}
                    className="absolute inset-0"
                    aria-label={`Ver cliente ${customer.full_name ?? customer.email}`}
                  />
                  {customer.full_name ?? '—'}
                </td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">{customer.email}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">{customer.phone ?? '—'}</td>
                <td className="px-6 py-4 relative z-10 w-px">
                  <RoleCell customer={customer} />
                </td>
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
          <div key={customer.id} className="relative bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-2">
            <Link
              href={customerHref(customer.id)}
              className="absolute inset-0 rounded-2xl"
              aria-label={`Ver cliente ${customer.full_name ?? customer.email}`}
            />
            <p className="font-medium truncate">{customer.full_name ?? '—'}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">{customer.email}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">{customer.phone ?? '—'}</p>
            <div className="relative z-10 mt-1 flex items-center gap-2 flex-wrap w-fit">
              <RoleCell customer={customer} />
              <NewsletterBadge subscribed={customer.newsletter_subscribed} />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
