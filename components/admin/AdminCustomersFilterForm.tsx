'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import {
  CUSTOMER_FILTER_KEYS,
  CUSTOMER_FILTER_LABELS,
  type CustomerFilterKey,
  normalizeCustomerFilters,
  serializeCustomerFilters,
  SHOW_ALL_FILTER_KEY,
} from '@/lib/constants/customer_filters'

const SEARCH_DEBOUNCE_MS = 300

type AdminCustomersFilterFormProps = {
  initialQuery: string
  initialFilters: CustomerFilterKey[]
}

// Reemplaza el <select> de "Suscritos al Newsletter" por un grupo de
// checkboxes (una categoría inclusiva por casilla) + un botón "Filtrar"
// explícito. La búsqueda sí sigue siendo en tiempo real (debounce, sin
// botón), como en AdminOrdersFilterForm, y navega conservando las
// categorías actualmente marcadas — todo resuelto por URL para que el
// listado quede paginado/filtrable server-side vía getAdminCustomersPage.
//
// Validación (requisito): hay que marcar AL MENOS 1 casilla. Si se
// presiona "Filtrar" sin ninguna, se muestra el aviso y NO se navega.
export default function AdminCustomersFilterForm({ initialQuery, initialFilters }: AdminCustomersFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [selected, setSelected] = useState<Set<CustomerFilterKey>>(() => new Set(initialFilters))
  const [showError, setShowError] = useState(false)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Evita navegar en el montaje inicial (searchParams ya reflejan
  // initialQuery/initialFilters) — solo se navega ante un cambio real.
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextSelected: Set<CustomerFilterKey>) {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    // Siempre se escribe `f` (aunque quede vacío) para distinguir "el
    // usuario dejó todo sin marcar" de "primera visita sin el parámetro".
    params.set('f', serializeCustomerFilters(nextSelected))

    router.push(`/admin/clientes?${params.toString()}`)
  }

  // Búsqueda en tiempo real: navega (con debounce) conservando las
  // categorías marcadas. Si no hay ninguna, la página muestra el estado
  // "selecciona al menos un filtro".
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }

    debounceRef.current = setTimeout(() => navigate(q, selected), SEARCH_DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  // "Mostrar Todos" es excluyente (requisito 1): marcarlo desmarca todo lo
  // demás; marcar cualquier otra casilla lo desmarca a él. La invariante se
  // aplica acá en la lógica (normalizeCustomerFilters), no solo en el
  // aspecto visual del checkbox.
  function toggleFilter(key: CustomerFilterKey, checked: boolean) {
    setSelected((prev) => {
      if (!checked) {
        const next = new Set(prev)
        next.delete(key)
        return next
      }
      if (key === SHOW_ALL_FILTER_KEY) return new Set<CustomerFilterKey>([SHOW_ALL_FILTER_KEY])
      const next = new Set(prev)
      next.delete(SHOW_ALL_FILTER_KEY)
      next.add(key)
      return next
    })
    if (checked) setShowError(false)
  }

  function handleSubmit() {
    // Defensa adicional: nunca navegar con un estado inválido (show_all
    // mezclado con otros), aunque la UI ya lo evite.
    const normalized = normalizeCustomerFilters(selected)
    if (normalized.length === 0) {
      setShowError(true)
      return
    }
    setShowError(false)
    navigate(q, new Set(normalized))
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col gap-4">
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o correo..."
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium mb-1">Categorías de clientes</legend>
        {CUSTOMER_FILTER_KEYS.map((key) => (
          <div key={key} className={key === SHOW_ALL_FILTER_KEY ? 'mt-1 pt-2 border-t dark:border-gray-800' : undefined}>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.has(key)}
                onChange={(e) => toggleFilter(key, e.target.checked)}
                className="rounded mt-0.5"
              />
              <span className={key === SHOW_ALL_FILTER_KEY ? 'font-medium' : undefined}>
                {CUSTOMER_FILTER_LABELS[key]}
              </span>
            </label>
          </div>
        ))}
      </fieldset>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={handleSubmit}
          className="flex items-center gap-2 bg-black text-white rounded-lg px-4 py-2 text-sm hover:bg-gray-800 transition"
        >
          <Search size={16} className="text-white" />
          Filtrar
        </button>
        {showError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            Selecciona al menos una categoría para filtrar.
          </p>
        )}
      </div>
    </div>
  )
}
