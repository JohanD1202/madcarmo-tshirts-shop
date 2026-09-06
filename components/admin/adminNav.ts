import {
  LayoutDashboard,
  BarChart3,
  Users,
  Package,
  RotateCcw,
  MessageSquareText,
  Warehouse,
  Shirt,
  HardHat,
  Gift,
  Tag,
  Tags,
  BadgePercent,
  PartyPopper,
  type LucideIcon,
} from 'lucide-react'

export type AdminNavLink = { href: string; label: string; icon: LucideIcon }

// Única fuente de verdad de la navegación del Panel Admin — la consumen
// tanto la barra lateral fija de escritorio como el menú hamburguesa de
// tablet/móvil (ver components/admin/AdminShell.tsx). El orden es
// intencional: Devoluciones y PQRSF van al final, en ese orden — no
// reordenar el resto.
export const ADMIN_NAV_LINKS: AdminNavLink[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/admin/clientes', label: 'Clientes', icon: Users },
  { href: '/admin/pedidos', label: 'Pedidos', icon: Package },
  { href: '/admin/stock', label: 'Stock', icon: Warehouse },
  { href: '/admin/camisetas', label: 'Camisetas', icon: Shirt },
  { href: '/admin/gorras', label: 'Gorras', icon: HardHat },
  { href: '/admin/combos', label: 'Combos', icon: Gift },
  { href: '/admin/categorias', label: 'Colecciones', icon: Tag },
  { href: '/admin/etiquetas', label: 'Etiquetas', icon: Tags },
  { href: '/admin/promociones', label: 'Promociones', icon: BadgePercent },
  { href: '/admin/campanas', label: 'Campañas', icon: PartyPopper },
  { href: '/admin/devoluciones', label: 'Devoluciones', icon: RotateCcw },
  { href: '/admin/pqrsf', label: 'PQRSF', icon: MessageSquareText },
]

// Marca activo el enlace cuya ruta corresponde a la URL actual. '/admin'
// (Dashboard) solo coincide de forma EXACTA; el resto coincide también con
// sus subrutas (p. ej. /admin/pedidos/123 resalta "Pedidos").
export function isAdminNavLinkActive(href: string, pathname: string): boolean {
  if (href === '/admin') return pathname === '/admin'
  return pathname === href || pathname.startsWith(`${href}/`)
}
