'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth/require_user'
import { requireAdmin } from '@/lib/auth/require_admin'
import {
  createReturn,
  updateReturnStatus,
  saveReturnAdminNotes,
  getAdminReturnDetail,
  getReturnDetailForProfile,
  type ReturnAdminFields,
} from '@/lib/services/return_service'
import { sendReturnConfirmationEmail, sendReturnStatusUpdateEmail } from '@/lib/email/return_email_service'
import { sendReturnCreatedAdminNotifications } from '@/lib/notifications/return_notifications_service'
import type {
  ReturnEmailItem,
  ReturnStatusEmailStatus,
} from '@/lib/email/templates/return_status_update_email'
import {
  RETURN_EVIDENCE_MAX_FILES,
  RETURN_EVIDENCE_MIN_FILES,
  RETURN_REASON_VALUES,
  RETURN_STATUS_VALUES,
  returnStatusSendsCustomerEmail,
} from '@/lib/returns/return_constants'
import { AppError } from '@/lib/errors/app_error'
import { errorMessage } from './action_state'
import type {
  CreateReturnItemInput,
  ReturnDetailItem,
  ReturnReason,
  ReturnStatus,
} from '@/types/database'

// Líneas de devolución resueltas (snapshot + composición de Combo en vivo)
// -> forma que consumen las plantillas de correo (renderItemsTable).
function toReturnEmailItems(items: ReturnDetailItem[]): ReturnEmailItem[] {
  return items.map((it) => ({
    product_name: it.product_name,
    product_reference: it.product_reference,
    product_type: (it.product_type as 'tshirt' | 'cap' | 'combo' | undefined) ?? undefined,
    color: it.color,
    size: it.size,
    quantity: it.quantity,
    unit_price: it.unit_price,
    combo: it.combo,
    reason: it.reason,
    reason_detail: it.reason_detail,
  }))
}

// ============================================================
// Cliente — crear solicitud (Mi Cuenta → asistente de devolución)
// ============================================================
// `productName` es solo para el correo de confirmación — la RPC usa el
// snapshot del pedido, nunca este valor.
export type CreateReturnPayloadItem = CreateReturnItemInput & { productName: string }

export type CreateReturnPayload = {
  orderId: string
  orderReference: string | null
  pickupAddress: string
  pickupCity: string
  pickupDepartment: string
  pickupNotes: string
  items: CreateReturnPayloadItem[]
}

export type CreateReturnActionResult =
  | { ok: true; number: string; emailWarning?: string }
  | { ok: false; error: string }

export async function createReturnAction(payload: CreateReturnPayload): Promise<CreateReturnActionResult> {
  try {
    const user = await requireUser()

    // Validación de forma (la autoritativa vive en la RPC create_return).
    if (!payload.orderId) return { ok: false, error: 'Pedido no válido.' }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return { ok: false, error: 'Selecciona al menos un producto para devolver.' }
    }
    let totalEvidence = 0
    for (const item of payload.items) {
      if (!item.orderItemId || !Number.isInteger(item.quantity) || item.quantity <= 0) {
        return { ok: false, error: 'Revisa las cantidades a devolver.' }
      }
      if (!RETURN_REASON_VALUES.includes(item.reason as ReturnReason)) {
        return { ok: false, error: 'Selecciona un motivo válido para cada producto.' }
      }
      if (!(item.reasonDetail ?? '').trim()) {
        return {
          ok: false,
          error: 'Describe con detalle el motivo de la devolución en "Cuéntanos más" para cada producto.',
        }
      }
      totalEvidence += Array.isArray(item.evidencePaths) ? item.evidencePaths.length : 0
    }
    if (totalEvidence < RETURN_EVIDENCE_MIN_FILES) {
      return { ok: false, error: 'Adjunta al menos 1 archivo (foto o video) a tu solicitud.' }
    }
    if (totalEvidence > RETURN_EVIDENCE_MAX_FILES) {
      return { ok: false, error: 'Puedes adjuntar como máximo 5 archivos en total.' }
    }
    if (
      !payload.pickupAddress.trim() ||
      !payload.pickupCity.trim() ||
      !payload.pickupDepartment.trim()
    ) {
      return { ok: false, error: 'Completa la dirección de recogida.' }
    }

    const { id: returnId, number } = await createReturn({
      orderId: payload.orderId,
      items: payload.items.map((item) => ({
        orderItemId: item.orderItemId,
        quantity: item.quantity,
        reason: item.reason,
        reasonDetail: (item.reasonDetail ?? '').trim(),
        evidencePaths: Array.isArray(item.evidencePaths) ? item.evidencePaths : [],
      })),
      pickupAddress: payload.pickupAddress.trim(),
      pickupCity: payload.pickupCity.trim(),
      pickupDepartment: payload.pickupDepartment.trim(),
      pickupNotes: payload.pickupNotes.trim(),
    })

    // --- La devolución YA está persistida. Nada de lo que sigue la borra. ---
    let emailWarning: string | undefined
    try {
      const email = user.email
      if (email) {
        // Ítems resueltos (referencia + composición de Combo) para que el
        // correo tenga el mismo detalle que Admin → Pedidos.
        const detail = await getReturnDetailForProfile(user.id, returnId)
        const result = await sendReturnConfirmationEmail(email, {
          id: returnId,
          number,
          orderReference: payload.orderReference,
          items: toReturnEmailItems(detail?.items ?? []),
        })
        if (!result.ok) {
          emailWarning =
            'Tu solicitud quedó registrada, pero no pudimos enviarte el correo de confirmación. Guarda tu número de devolución.'
        }
      }
    } catch {
      emailWarning =
        'Tu solicitud quedó registrada, pero no pudimos enviarte el correo de confirmación. Guarda tu número de devolución.'
    }

    // Notificación a administradores (best-effort, nunca lanza — igual que
    // el flujo de PQRSF / pedido nuevo).
    await sendReturnCreatedAdminNotifications(returnId)

    revalidatePath('/mi-cuenta/devoluciones')
    revalidatePath('/admin/devoluciones')

    return { ok: true, number, emailWarning }
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err, 'No pudimos registrar tu solicitud de devolución en este momento.'),
    }
  }
}

// ============================================================
// Admin — gestión de la devolución
// ============================================================
export type UpdateReturnStatusResult = { error?: string; emailWarning?: string }

export async function updateReturnStatusAction(
  id: string,
  status: ReturnStatus,
  fields: ReturnAdminFields = {}
): Promise<UpdateReturnStatusResult> {
  try {
    await requireAdmin()
    if (!RETURN_STATUS_VALUES.includes(status)) {
      return { error: 'Estado de devolución inválido' }
    }
    await updateReturnStatus(id, status, fields)

    revalidatePath('/admin/devoluciones')
    revalidatePath(`/admin/devoluciones/${id}`)
    revalidatePath('/mi-cuenta/devoluciones')
    revalidatePath(`/mi-cuenta/devoluciones/${id}`)

    // Correo AL CLIENTE por este cambio de estado (nunca a admins; nunca en
    // 'cerrada'). 'rechazada' SÍ envía correo, con el motivo del rechazo
    // (ver RETURN_STATUS_CUSTOMER_EMAIL). La devolución ya quedó actualizada:
    // un fallo de correo se reporta como aviso, no revierte nada. Mismo
    // criterio que createReturnAction.
    let emailWarning: string | undefined
    if (returnStatusSendsCustomerEmail(status)) {
      try {
        const detail = await getAdminReturnDetail(id)
        if (detail?.customer_email) {
          const result = await sendReturnStatusUpdateEmail(detail.customer_email, {
            id: detail.id,
            number: detail.number,
            status: status as ReturnStatusEmailStatus,
            orderReference: detail.order_reference,
            items: toReturnEmailItems(detail.items),
            adminNote: fields.note ?? null,
            trackingNumber: detail.tracking_number,
            carrierInfo: detail.carrier_info,
            refundAmount: detail.refund_amount,
            refundMethod: detail.refund_method,
          })
          if (!result.ok) {
            emailWarning =
              'El estado se actualizó, pero no se pudo enviar el correo al cliente. Revisa e informa manualmente si es necesario.'
          }
        }
      } catch {
        emailWarning =
          'El estado se actualizó, pero no se pudo enviar el correo al cliente. Revisa e informa manualmente si es necesario.'
      }
    }

    return { emailWarning }
  } catch (err) {
    return { error: errorMessage(err, 'No se pudo actualizar la devolución') }
  }
}

export async function saveReturnNotesAction(id: string, notes: string): Promise<UpdateReturnStatusResult> {
  try {
    await requireAdmin()
    if (typeof notes !== 'string' || notes.length > 5000) {
      throw new AppError('Observaciones inválidas', 'INVALID_RETURN_NOTES')
    }
    await saveReturnAdminNotes(id, notes)
    revalidatePath(`/admin/devoluciones/${id}`)
    return {}
  } catch (err) {
    return { error: errorMessage(err, 'No se pudieron guardar las observaciones') }
  }
}
