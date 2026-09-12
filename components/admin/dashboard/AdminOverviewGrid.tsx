import Link from 'next/link'
import type { DashboardStats } from '@/lib/services/dashboard_service'

const numberFmt = new Intl.NumberFormat('es-CO')

// Totales globales del catálogo y de administración (independientes del
// período). Cada tarjeta enlaza a la sección real donde se gestiona ese
// dato — el Dashboard solo resume.
type Card = { key: keyof DashboardStats; label: string; href: string; hint?: string }

const CARDS: Card[] = [
  { key: 'totalProducts', label: 'Total productos', href: '/admin/stock', hint: 'Camisetas + gorras + combos' },
  { key: 'totalTshirts', label: 'Camisetas', href: '/admin/camisetas' },
  { key: 'totalCaps', label: 'Gorras', href: '/admin/gorras' },
  { key: 'totalCombos', label: 'Combos', href: '/admin/combos' },
  { key: 'totalCategories', label: 'Colecciones', href: '/admin/categorias' },
  { key: 'totalTags', label: 'Etiquetas', href: '/admin/etiquetas' },
  { key: 'activePromotions', label: 'Promociones activas', href: '/admin/promociones' },
  { key: 'totalCustomers', label: 'Clientes', href: '/admin/clientes' },
]

export default function AdminOverviewGrid({ stats }: { stats: DashboardStats }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
      {CARDS.map((card) => (
        <Link
          key={card.key}
          href={card.href}
          className="group bg-white dark:bg-gray-900 rounded-2xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition"
        >
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-1">{card.label}</p>
          <p className="text-xl sm:text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
            {numberFmt.format(stats[card.key])}
          </p>
          {card.hint && <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">{card.hint}</p>}
        </Link>
      ))}
    </div>
  )
}
