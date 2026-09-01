import Link from 'next/link'
import { LayoutDashboard, Users, Package, RotateCcw, MessageSquareText, Warehouse, Shirt, HardHat, Gift, Tag, Tags, BadgePercent, PartyPopper } from 'lucide-react'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-gray-100 dark:bg-gray-950">

      {/* Sidebar */}
      <aside className="w-64 shrink-0 bg-white dark:bg-gray-900 border-r dark:border-gray-800 flex flex-col">
        <div className="px-6 py-5 border-b dark:border-gray-800">
          <span className="text-lg font-semibold tracking-wide">Madcarmo Admin</span>
        </div>

        <nav className="flex flex-col gap-1 p-4">
          <Link
            href="/admin"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <LayoutDashboard size={18} />
            Dashboard
          </Link>
          <Link
            href="/admin/clientes"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Users size={18} />
            Clientes
          </Link>
          <Link
            href="/admin/pedidos"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Package size={18} />
            Pedidos
          </Link>
          <Link
            href="/admin/stock"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Warehouse size={18} />
            Stock
          </Link>
          <Link
            href="/admin/camisetas"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Shirt size={18} />
            Camisetas
          </Link>
          <Link
            href="/admin/gorras"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <HardHat size={18} />
            Gorras
          </Link>
          <Link
            href="/admin/combos"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Gift size={18} />
            Combos
          </Link>
          <Link
            href="/admin/categorias"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Tag size={18} />
            Colecciones
          </Link>
          <Link
            href="/admin/etiquetas"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Tags size={18} />
            Etiquetas
          </Link>
          <Link
            href="/admin/promociones"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <BadgePercent size={18} />
            Promociones
          </Link>
          <Link
            href="/admin/campanas"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <PartyPopper size={18} />
            Campañas
          </Link>
          {/* Devoluciones y PQRSF van al final a propósito, en ese orden
              (Devoluciones penúltimo, PQRSF último) — no reordenar el resto. */}
          <Link
            href="/admin/devoluciones"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <RotateCcw size={18} />
            Devoluciones
          </Link>
          <Link
            href="/admin/pqrsf"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <MessageSquareText size={18} />
            PQRSF
          </Link>
        </nav>
      </aside>

      {/* Contenido */}
      <main className="flex-1 min-w-0 p-8">
        {children}
      </main>

    </div>
  )
}