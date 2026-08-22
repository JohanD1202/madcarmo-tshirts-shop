'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import {
  ADMIN_STOCK_AVAILABILITY_VALUES,
  ADMIN_STOCK_AVAILABILITY_LABELS,
  ADMIN_STOCK_PRODUCT_TYPE_VALUES,
  ADMIN_STOCK_PRODUCT_TYPE_LABELS,
} from '@/lib/constants/inventory_movements'
import type { AdminStockAvailabilityFilter, AdminStockProductTypeFilter } from '@/types/database'

const SEARCH_DEBOUNCE_MS = 300

type AdminStockFilterFormProps = {
  initialQuery: string
  initialAvailability: AdminStockAvailabilityFilter
  initialProductType: AdminStockProductTypeFilter
}

// Mismo patrón exacto que AdminOrdersFilterForm: navega por URL (con
// debounce en el texto, sin botón "Buscar"), sin fetch propio — el listado
// server-side (page.tsx) queda paginado/filtrable igual que el resto del
// Admin. Búsqueda + dos filtros independientes (disponibilidad, tipo de
// producto — Fase 4A): "no implementar un sistema excesivamente complejo"
// (ver especificación de Fase 3, sección 3).
export default function AdminStockFilterForm({ initialQuery, initialAvailability, initialProductType }: AdminStockFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [availability, setAvailability] = useState<AdminStockAvailabilityFilter>(initialAvailability)
  const [productType, setProductType] = useState<AdminStockProductTypeFilter>(initialProductType)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextAvailability: AdminStockAvailabilityFilter, nextProductType: AdminStockProductTypeFilter) {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    if (nextAvailability !== 'all') params.set('availability', nextAvailability)
    if (nextProductType !== 'all') params.set('product_type', nextProductType)

    router.push(`/admin/stock?${params.toString()}`)
  }

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }

    debounceRef.current = setTimeout(() => navigate(q, availability, productType), SEARCH_DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function handleAvailabilityChange(value: AdminStockAvailabilityFilter) {
    setAvailability(value)
    navigate(q, value, productType)
  }

  function handleProductTypeChange(value: AdminStockProductTypeFilter) {
    setProductType(value)
    navigate(q, availability, value)
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o referencia..."
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <select
        value={productType}
        onChange={(e) => handleProductTypeChange(e.target.value as AdminStockProductTypeFilter)}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      >
        {ADMIN_STOCK_PRODUCT_TYPE_VALUES.map((value) => (
          <option key={value} value={value}>
            {ADMIN_STOCK_PRODUCT_TYPE_LABELS[value]}
          </option>
        ))}
      </select>

      <select
        value={availability}
        onChange={(e) => handleAvailabilityChange(e.target.value as AdminStockAvailabilityFilter)}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      >
        {ADMIN_STOCK_AVAILABILITY_VALUES.map((value) => (
          <option key={value} value={value}>
            {ADMIN_STOCK_AVAILABILITY_LABELS[value]}
          </option>
        ))}
      </select>
    </div>
  )
}
