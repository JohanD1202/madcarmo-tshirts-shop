'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { PQRSF_STATUS_OPTIONS } from '@/lib/pqrsf/pqrsf_constants'
import { PQRSF_DEADLINE_FILTER_OPTIONS, type PqrsfDeadlineFilter } from '@/lib/pqrsf/pqrsf_deadline'
import type { PqrsfStatus } from '@/types/database'

const SEARCH_DEBOUNCE_MS = 300

type AdminPqrsfFilterFormProps = {
  initialQuery: string
  initialStatus: PqrsfStatus | ''
  initialPlazo: PqrsfDeadlineFilter | ''
}

// Mismo patrón que AdminOrdersFilterForm: búsqueda con debounce + filtros de
// estado y de plazo, todo resuelto por query params en la URL (paginado/
// filtrado server-side). Los filtros son acumulativos: buscador + estado +
// plazo se combinan.
export default function AdminPqrsfFilterForm({
  initialQuery,
  initialStatus,
  initialPlazo,
}: AdminPqrsfFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [status, setStatus] = useState<PqrsfStatus | ''>(initialStatus)
  const [plazo, setPlazo] = useState<PqrsfDeadlineFilter | ''>(initialPlazo)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextStatus: PqrsfStatus | '', nextPlazo: PqrsfDeadlineFilter | '') {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    if (nextStatus) params.set('status', nextStatus)
    if (nextPlazo) params.set('plazo', nextPlazo)
    router.push(`/admin/pqrsf?${params.toString()}`)
  }

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    debounceRef.current = setTimeout(() => navigate(q, status, plazo), SEARCH_DEBOUNCE_MS)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function handleStatusChange(value: PqrsfStatus | '') {
    setStatus(value)
    navigate(q, value, plazo)
  }

  function handlePlazoChange(value: PqrsfDeadlineFilter | '') {
    setPlazo(value)
    navigate(q, status, value)
  }

  const selectClass =
    'border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100'

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por radicado, nombre o correo…"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <select
        value={status}
        onChange={(e) => handleStatusChange(e.target.value as PqrsfStatus | '')}
        className={selectClass}
        aria-label="Filtrar por estado"
      >
        <option value="">Todos los estados</option>
        {PQRSF_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <select
        value={plazo}
        onChange={(e) => handlePlazoChange(e.target.value as PqrsfDeadlineFilter | '')}
        className={selectClass}
        aria-label="Filtrar por plazo máximo"
      >
        <option value="">Todos los plazos</option>
        {PQRSF_DEADLINE_FILTER_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
