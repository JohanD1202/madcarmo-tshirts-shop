'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { RETURN_ACTIVE_STATUS_OPTIONS } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'

const SEARCH_DEBOUNCE_MS = 300

type Props = {
  initialQuery: string
  initialStatus: ReturnStatus | ''
}

// Mismo patrón que AdminPqrsfFilterForm: búsqueda con debounce + filtro de
// estado, resueltos por query params (filtrado/paginado server-side).
export default function AdminReturnsFilterForm({ initialQuery, initialStatus }: Props) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [status, setStatus] = useState<ReturnStatus | ''>(initialStatus)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextStatus: ReturnStatus | '') {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    if (nextStatus) params.set('status', nextStatus)
    router.push(`/admin/devoluciones?${params.toString()}`)
  }

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    debounceRef.current = setTimeout(() => navigate(q, status), SEARCH_DEBOUNCE_MS)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function handleStatusChange(value: ReturnStatus | '') {
    setStatus(value)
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
          placeholder="Buscar por número, nombre o correo…"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <select
        value={status}
        onChange={(e) => handleStatusChange(e.target.value as ReturnStatus | '')}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        aria-label="Filtrar por estado"
      >
        <option value="">Todos los estados</option>
        {RETURN_ACTIVE_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
