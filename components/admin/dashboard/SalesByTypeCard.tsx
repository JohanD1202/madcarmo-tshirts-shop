import type { ProductType } from '@/types/database'
import type { SalesByType } from '@/lib/dashboard/dashboard_products'

const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

// Cada tipo con su propio tono (no solo color: la etiqueta y el % van en
// texto). Tonos suaves que contrastan en claro y oscuro.
const BAR: Record<ProductType, string> = {
  tshirt: 'bg-gray-900 dark:bg-gray-100',
  cap: 'bg-gray-500 dark:bg-gray-400',
  combo: 'bg-gray-400 dark:bg-gray-500',
}

// Ventas por tipo — reparto de la facturación del período entre camisetas,
// gorras y combos. Datos reales de order_items; no duplica la sección de
// productos.
export default function SalesByTypeCard({ data }: { data: SalesByType }) {
  if (data.totalRevenue === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">Sin ventas en este período.</p>
  }

  return (
    <ul className="flex flex-col gap-3">
      {data.rows.map((row) => (
        <li key={row.type}>
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <span className="text-sm text-gray-800 dark:text-gray-200">{row.label}</span>
            <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
              {row.sharePct.toLocaleString('es-CO', { maximumFractionDigits: 0 })}% ·{' '}
              {currencyFmt.format(row.revenue)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${BAR[row.type]}`}
              style={{ width: `${Math.max(row.sharePct, row.revenue > 0 ? 2 : 0)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
