'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { updateOrderStatus } from '@/lib/services/orders_service'
import { sendOrderStatusChangeNotification, type OrderStatusChangeNotifiableStatus } from '@/lib/notifications/order_notifications_service'
import { ORDER_STATUS_VALUES, ORDER_STATUS_LABELS } from '@/lib/constants/order_status'
import { assertValidPackedPhotoType, PACKED_PHOTO_MAX_BYTES } from '@/lib/email/packed_photo_constraints'
import type { OrderStatus } from '@/types/database'
import { errorMessage } from './action_state'

const NOTIFIABLE_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>(['packed', 'shipped', 'delivered', 'cancelled'])

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key)
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export type UpdateOrderStatusActionResult = {
  // Nada se guardó (validación, transición inválida, no autorizado...).
  error?: string
  // El estado SÍ se guardó, pero el correo al cliente falló (ver requisito
  // 14 "no debemos dejar al sistema creyendo que el correo fue enviado") —
  // se distingue de `error` porque la UI debe reflejar igual el nuevo
  // estado (ya es un hecho en la base de datos), solo que avisando que el
  // correo no salió.
  emailError?: string
}

// Único punto donde un cambio de estado de pedido se persiste Y notifica
// (ver requisito 11 "el correo debe enviarse ÚNICAMENTE cuando el admin
// presione explícitamente el botón"). formData solo se usa para los campos
// condicionales por estado destino (ver lib/orders/order_status_rules.ts):
//   - packed:  packedPhoto (File, opcional, máx. 1 — nunca más de una
//              porque el input del lado del cliente es un <input type="file">
//              simple, sin `multiple`, y acá solo se lee formData.get(), no
//              getAll()).
//   - shipped: trackingNumber + carrierInfo (ambos obligatorios, validados
//              en updateOrderStatus).
export async function updateOrderStatusAction(
  orderId: string,
  status: OrderStatus,
  formData: FormData
): Promise<UpdateOrderStatusActionResult> {
  try {
    await requireAdmin()

    if (!ORDER_STATUS_VALUES.includes(status)) {
      return { error: 'Estado de pedido inválido' }
    }

    let photo: { buffer: Buffer; contentType: string } | undefined
    if (status === 'packed') {
      const photoFile = formData.get('packedPhoto')
      if (photoFile instanceof File && photoFile.size > 0) {
        // La compresión real (la que evita el límite de 1MB del body de
        // Server Actions) ya ocurrió en el navegador — ver
        // compress_packed_photo.ts, llamado desde OrderStatusManager antes
        // de armar este FormData. Esta es la segunda capa de defensa
        // (nunca confiar solo en el cliente, ver requisito de seguridad):
        // si por lo que sea llegara un archivo fuera de presupuesto, se
        // rechaza acá también en vez de intentar adjuntarlo igual.
        assertValidPackedPhotoType(photoFile)
        if (photoFile.size > PACKED_PHOTO_MAX_BYTES) {
          return { error: 'La foto adjunta es demasiado pesada. Intenta con otra foto.' }
        }
        photo = { buffer: Buffer.from(await photoFile.arrayBuffer()), contentType: photoFile.type }
      }
    }

    const { historyId } = await updateOrderStatus(orderId, status, {
      trackingNumber: formString(formData, 'trackingNumber'),
      carrierInfo: formString(formData, 'carrierInfo'),
    })

    // A partir de acá el estado YA está guardado — un fallo más abajo
    // (envío del correo) no debe reportarse como si nada se hubiera
    // guardado (ver `emailError` arriba).
    revalidatePath('/admin/pedidos')
    revalidatePath(`/admin/pedidos/${orderId}`)

    if (NOTIFIABLE_STATUSES.has(status)) {
      const notifyResult = await sendOrderStatusChangeNotification(
        historyId,
        status as OrderStatusChangeNotifiableStatus,
        photo
      )

      if (!notifyResult.ok) {
        return {
          emailError: `El pedido se marcó como "${ORDER_STATUS_LABELS[status]}", pero no se pudo enviar el correo al cliente: ${notifyResult.error}`,
        }
      }
    }

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado del pedido') }
  }
}
