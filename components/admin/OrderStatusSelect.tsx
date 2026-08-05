'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { updateOrderStatusAction } from '@/lib/actions/admin_orders_actions'
import { useToast } from '@/contexts/ToastContext'
import { ORDER_STATUS_VALUES, ORDER_STATUS_LABELS } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'

type OrderStatusSelectProps = {
  orderId: string
  status: OrderStatus
}

export default function OrderStatusSelect({ orderId, status }: OrderStatusSelectProps) {
  const router = useRouter()
  const { showToast } = useToast()
  // Estado local optimista: refleja el cambio de inmediato en el <select> en
  // vez de esperar a que termine la Server Action + router.refresh() — se
  // revierte a `previous` si la actualización falla.
  const [value, setValue] = useState(status)
  const [isPending, startTransition] = useTransition()

  function handleChange(next: OrderStatus) {
    if (next === value || isPending) return
    const previous = value
    setValue(next)

    startTransition(async () => {
      const result = await updateOrderStatusAction(orderId, next)
      if (result.error) {
        setValue(previous)
        showToast(result.error, 'error')
        return
      }
      showToast('Estado del pedido actualizado')
      router.refresh()
    })
  }

  return (
    <select
      value={value}
      disabled={isPending}
      onChange={(e) => handleChange(e.target.value as OrderStatus)}
      aria-label="Estado del pedido"
      className="border rounded-lg px-3 py-2 text-sm bg-white disabled:opacity-50"
    >
      {ORDER_STATUS_VALUES.map((option) => (
        <option key={option} value={option}>
          {ORDER_STATUS_LABELS[option]}
        </option>
      ))}
    </select>
  )
}
