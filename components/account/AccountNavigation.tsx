'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { UserRound, MapPin, Package, CreditCard, KeyRound, Heart } from 'lucide-react'

const ACCOUNT_NAV_ITEMS = [
  { href: '/mi-cuenta', label: 'Datos Personales', icon: UserRound },
  { href: '/mi-cuenta/direcciones', label: 'Direcciones', icon: MapPin },
  { href: '/mi-cuenta/pedidos', label: 'Pedidos', icon: Package },
  { href: '/mi-cuenta/metodos-de-pago', label: 'Métodos de Pago', icon: CreditCard },
  { href: '/mi-cuenta/autenticacion', label: 'Autenticación', icon: KeyRound },
  { href: '/mi-cuenta/favoritos', label: 'Mis Favoritos', icon: Heart },
] as const

export default function AccountNavigation() {
  const pathname = usePathname()

  return (
    <nav className="flex items-center gap-1 min-w-max">
      {ACCOUNT_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        // '/mi-cuenta' es tanto la ruta de Datos Personales como el prefijo
        // de todas las demás secciones (/mi-cuenta/direcciones, ...): exact
        // match evita que quede marcada como activa en todas ellas.
        const isActive = href === '/mi-cuenta' ? pathname === href : pathname.startsWith(href)

        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition ${
              isActive ? 'bg-black text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
            }`}
          >
            <Icon size={16} />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
