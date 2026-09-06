import type { AnalyticsKpis } from '@/lib/services/admin_analytics_service'

const numberFmt = new Intl.NumberFormat('es-CO')
const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

// Métricas principales — mismas cards que app/admin/page.tsx (Dashboard).
// Todos los valores vienen de GA4 Data API ya agregados; no se calcula
// nada aquí.
export default function AnalyticsKpiGrid({ kpis }: { kpis: AnalyticsKpis }) {
  const cards: { label: string; value: string; hint?: string }[] = [
    { label: 'Usuarios', value: numberFmt.format(kpis.users) },
    { label: 'Sesiones', value: numberFmt.format(kpis.sessions) },
    { label: 'Vistas de productos', value: numberFmt.format(kpis.productViews), hint: 'evento view_item' },
    { label: 'Añadidos al carrito', value: numberFmt.format(kpis.addToCarts), hint: 'evento add_to_cart' },
    { label: 'Checkouts iniciados', value: numberFmt.format(kpis.checkouts), hint: 'evento begin_checkout' },
    { label: 'Compras', value: numberFmt.format(kpis.purchases), hint: 'evento purchase' },
    { label: 'Ingresos', value: currencyFmt.format(kpis.revenue), hint: 'purchaseRevenue' },
  ]

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
      {cards.map((card) => (
        <div
          key={card.label}
          className="bg-white dark:bg-gray-900 rounded-2xl p-6 border dark:border-gray-800"
        >
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{card.label}</p>
          <p className="text-3xl font-semibold tabular-nums break-words">{card.value}</p>
          {card.hint && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{card.hint}</p>
          )}
        </div>
      ))}
    </div>
  )
}
