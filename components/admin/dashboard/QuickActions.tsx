import Link from 'next/link'
import { Gift, HardHat, Package, Plus, Shirt, Warehouse } from 'lucide-react'

// Accesos rápidos a acciones frecuentes — rutas REALES del panel, sin crear
// ninguna nueva.
const ACTIONS: { href: string; label: string; icon: typeof Plus; primary?: boolean }[] = [
  { href: '/admin/camisetas/nueva', label: 'Nueva camiseta', icon: Shirt, primary: true },
  { href: '/admin/gorras/nueva', label: 'Nueva gorra', icon: HardHat, primary: true },
  { href: '/admin/combos/nueva', label: 'Nuevo combo', icon: Gift, primary: true },
  { href: '/admin/pedidos', label: 'Ver pedidos', icon: Package },
  { href: '/admin/stock', label: 'Ver stock', icon: Warehouse },
]

export default function QuickActions() {
  return (
    <div className="flex flex-wrap gap-2">
      {ACTIONS.map((action) => {
        const Icon = action.icon
        return (
          <Link
            key={action.href}
            href={action.href}
            className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
              action.primary
                ? 'bg-black text-white dark:bg-white dark:text-black hover:opacity-90'
                : 'border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {action.primary && <Plus size={14} aria-hidden="true" />}
            <Icon size={14} aria-hidden="true" />
            {action.label}
          </Link>
        )
      })}
    </div>
  )
}
