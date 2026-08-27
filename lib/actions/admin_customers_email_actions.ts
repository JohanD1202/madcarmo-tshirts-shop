'use server'

import { requireAdmin } from '@/lib/auth/require_admin'
import { errorMessage } from './action_state'
import {
  CUSTOMER_EMAIL_SEGMENT_KEYS,
  EMAILS_NOT_ENABLED_MESSAGE,
  isCustomerEmailSegmentKey,
  type CustomerEmailSegmentKey,
} from '@/lib/constants/customer_email_segments'

// Admin -> Clientes -> Acciones -> "Enviar Correos".
//
// EN ESTA FASE NO SE ENVÍA NINGÚN CORREO. No se llama a MailerLite ni a
// Resend, no se crean campañas, no se agregan suscriptores, no se dispara
// ninguna automatización, no se toca newsletter_subscribers y no se
// escribe en la base de datos. Esta acción solo:
//   1. valida requireAdmin() (una Server Action es alcanzable por POST
//      directo sin pasar por proxy.ts);
//   2. valida server-side que los segmentos pedidos sean válidos y >= 1
//      (nunca se confía en lo que mande el cliente);
//   3. responde de forma estructurada dejando claro qué segmentos se
//      querían procesar y que el envío todavía no está habilitado.
//
// Cuando exista la integración con MailerLite, ESTE es el punto donde se
// mapeará cada segmento a su grupo/trigger/automatización (ver
// lib/constants/customer_email_segments.ts). No se crea una cola falsa
// mientras tanto.

export type QueueCustomerEmailInput = {
  segments: CustomerEmailSegmentKey[]
}

export type QueueCustomerEmailResult =
  | { success: true; queued: false; segments: CustomerEmailSegmentKey[]; message: string }
  | { success: false; error: string }

export async function queueCustomerEmailAction(
  input: QueueCustomerEmailInput
): Promise<QueueCustomerEmailResult> {
  try {
    await requireAdmin()

    const raw = Array.isArray(input?.segments) ? input.segments : []
    const segments = CUSTOMER_EMAIL_SEGMENT_KEYS.filter(
      (key) => raw.includes(key) && isCustomerEmailSegmentKey(key)
    )

    if (segments.length === 0) {
      return { success: false, error: 'Selecciona al menos un segmento.' }
    }
    // Rechaza cualquier valor que no sea un segmento conocido (no se ignora
    // en silencio un payload manipulado).
    if (raw.some((key) => !isCustomerEmailSegmentKey(key))) {
      return { success: false, error: 'Segmento no válido.' }
    }

    return {
      success: true,
      queued: false,
      segments,
      message: EMAILS_NOT_ENABLED_MESSAGE,
    }
  } catch (err) {
    return { success: false, error: errorMessage(err, 'No se pudo procesar la acción') }
  }
}
