'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'

const SEARCH_DEBOUNCE_MS = 300

type AdminCustomersFilterFormProps = {
  initialQuery: string
  initialNewsletterOnly: boolean
}

// Mismo patrón que AdminOrdersFilterForm.tsx (búsqueda en tiempo real con
// debounce, filtros por <select>, todo resuelto por URL para que quede
// paginado/filtrable server-side vía getAdminCustomersPage) — un solo
// campo de búsqueda (nombre o correo, ver admin_list_customers) y un
// <select> para "Suscritos al Newsletter" en vez de los dos <select> de
// estado/pago de Pedidos.
export default function AdminCustomersFilterForm({ initialQuery, initialNewsletterOnly }: AdminCustomersFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [newsletterOnly, setNewsletterOnly] = useState(initialNewsletterOnly)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Evita navegar en el montaje inicial (searchParams ya reflejan
  // initialQuery/initialNewsletterOnly) — solo se navega ante un cambio
  // real del usuario.
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextNewsletterOnly: boolean) {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    if (nextNewsletterOnly) params.set('newsletter', 'subscribed')

    router.push(`/admin/clientes?${params.toString()}`)
  }

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }

    debounceRef.current = setTimeout(() => navigate(q, newsletterOnly), SEARCH_DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function handleNewsletterChange(value: boolean) {
    setNewsletterOnly(value)
    navigate(q, value)
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o correo..."
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <select
        value={newsletterOnly ? 'subscribed' : ''}
        onChange={(e) => handleNewsletterChange(e.target.value === 'subscribed')}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      >
        <option value="">Todos</option>
        <option value="subscribed">Suscritos al Newsletter</option>
      </select>
    </div>
  )
}
