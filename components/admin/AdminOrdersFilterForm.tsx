'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { ORDER_STATUS_VALUES, ORDER_STATUS_LABELS, PAYMENT_STATUS_VALUES, PAYMENT_STATUS_LABELS } from '@/lib/constants/order_status'
import type { OrderStatus, OrderPaymentStatus } from '@/types/database'

const SEARCH_DEBOUNCE_MS = 300

type AdminOrdersFilterFormProps = {
  initialQuery: string
  initialStatus: OrderStatus | ''
  initialPaymentStatus: OrderPaymentStatus | ''
}

export default function AdminOrdersFilterForm({
  initialQuery,
  initialStatus,
  initialPaymentStatus,
}: AdminOrdersFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [status, setStatus] = useState<OrderStatus | ''>(initialStatus)
  const [paymentStatus, setPaymentStatus] = useState<OrderPaymentStatus | ''>(initialPaymentStatus)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Evita navegar en el montaje inicial (searchParams ya reflejan initialQuery/
  // initialStatus/initialPaymentStatus) — solo se navega ante un cambio real
  // del usuario.
  const isFirstRender = useRef(true)

  function navigate(nextQ: string, nextStatus: OrderStatus | '', nextPaymentStatus: OrderPaymentStatus | '') {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    const params = new URLSearchParams()
    if (nextQ) params.set('q', nextQ)
    if (nextStatus) params.set('status', nextStatus)
    if (nextPaymentStatus) params.set('payment_status', nextPaymentStatus)

    router.push(`/admin/pedidos?${params.toString()}`)
  }

  // Búsqueda en tiempo real: navega (con debounce, sin botón "Buscar") cada
  // vez que cambia el texto — misma idea de "tiempo real" que useProductSearch
  // en la tienda, pero resuelto por URL (patrón ya usado por
  // AdminTshirtsFilterForm) en vez de un fetch propio, para que quede
  // paginado/filtrable server-side igual que el resto del listado.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }

    debounceRef.current = setTimeout(() => navigate(q, status, paymentStatus), SEARCH_DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function handleStatusChange(value: OrderStatus | '') {
    setStatus(value)
    navigate(q, value, paymentStatus)
  }

  function handlePaymentStatusChange(value: OrderPaymentStatus | '') {
    setPaymentStatus(value)
    navigate(q, status, value)
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por referencia, cliente, documento o teléfono..."
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
      </div>

      <select
        value={status}
        onChange={(e) => handleStatusChange(e.target.value as OrderStatus | '')}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      >
        <option value="">Todos los estados</option>
        {ORDER_STATUS_VALUES.map((value) => (
          <option key={value} value={value}>
            {ORDER_STATUS_LABELS[value]}
          </option>
        ))}
      </select>

      <select
        value={paymentStatus}
        onChange={(e) => handlePaymentStatusChange(e.target.value as OrderPaymentStatus | '')}
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
      >
        <option value="">Todos los pagos</option>
        {PAYMENT_STATUS_VALUES.map((value) => (
          <option key={value} value={value}>
            {PAYMENT_STATUS_LABELS[value]}
          </option>
        ))}
      </select>
    </div>
  )
}
