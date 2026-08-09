'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { updateOrderStatus } from '@/lib/services/orders_service'
import { ORDER_STATUS_VALUES } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'
import { errorMessage } from './action_state'

export async function updateOrderStatusAction(orderId: string, status: OrderStatus): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!ORDER_STATUS_VALUES.includes(status)) {
      return { error: 'Estado de pedido inválido' }
    }

    await updateOrderStatus(orderId, status)

    revalidatePath('/admin/pedidos')
    revalidatePath(`/admin/pedidos/${orderId}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado del pedido') }
  }
}
