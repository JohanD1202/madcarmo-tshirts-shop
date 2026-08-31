'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth/require_user'
import { requireAdmin } from '@/lib/auth/require_admin'
import { createReturn, updateReturnStatus, saveReturnAdminNotes, type ReturnAdminFields } from '@/lib/services/return_service'
import { sendReturnConfirmationEmail } from '@/lib/email/return_email_service'
import {
  RETURN_REASON_LABELS,
  RETURN_REASON_VALUES,
  RETURN_STATUS_VALUES,
} from '@/lib/returns/return_constants'
import { AppError } from '@/lib/errors/app_error'
import { errorMessage } from './action_state'
import type { CreateReturnItemInput, ReturnReason, ReturnStatus } from '@/types/database'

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
    for (const item of payload.items) {
      if (!item.orderItemId || !Number.isInteger(item.quantity) || item.quantity <= 0) {
        return { ok: false, error: 'Revisa las cantidades a devolver.' }
      }
      if (!RETURN_REASON_VALUES.includes(item.reason as ReturnReason)) {
        return { ok: false, error: 'Selecciona un motivo válido para cada producto.' }
      }
    }
    if (
      !payload.pickupAddress.trim() ||
      !payload.pickupCity.trim() ||
      !payload.pickupDepartment.trim()
    ) {
      return { ok: false, error: 'Completa la dirección de recogida.' }
    }

    const { number } = await createReturn({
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
        const result = await sendReturnConfirmationEmail(email, {
          number,
          orderReference: payload.orderReference,
          items: payload.items.map((item) => ({
            name: item.productName,
            quantity: item.quantity,
            reasonLabel: RETURN_REASON_LABELS[item.reason as ReturnReason] ?? item.reason,
          })),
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
export type UpdateReturnStatusResult = { error?: string }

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

    return {}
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
