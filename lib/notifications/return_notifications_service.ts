import { createAdminClient } from '@/lib/supabase/admin'
import { sendAdminNewReturnEmail } from '@/lib/email/return_email_service'
import { getComboCompositions } from '@/lib/services/combos_service'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import type { ReturnEmailItem } from '@/lib/email/templates/return_status_update_email'
import type { ReturnReason } from '@/types/database'

const RETURN_COLUMNS =
  'id, number, order_id, customer_name, customer_email, customer_phone, pickup_address, pickup_city, pickup_department, pickup_notes, created_at'
const RETURN_ITEM_COLUMNS =
  'product_id, product_reference, product_type, product_name, color, size, unit_price, quantity, reason, reason_detail'

type RawReturnItem = {
  product_id: string | null
  product_reference: string | null
  product_type: string | null
  product_name: string | null
  color: string | null
  size: string | null
  unit_price: number
  quantity: number
  reason: ReturnReason | null
  reason_detail: string | null
}

// Notifica a TODOS los administradores de Madcarmo cuando entra una
// devolución nueva (requisito 4). Espejo EXACTO de
// sendPqrsfCreatedAdminNotifications: usa el cliente service_role
// (lib/supabase/admin.ts) porque (a) lee la fila saltándose RLS y (b) llama
// get_admin_emails, una RPC otorgada únicamente a service_role — los correos
// de administradores NO se hardcodean.
//
// Best-effort: cualquier fallo se registra y se traga. NUNCA lanza — el
// llamador (createReturnAction) ya devolvió el número al cliente y esta
// notificación no puede hacer "desaparecer" una devolución bien guardada.
export async function sendReturnCreatedAdminNotifications(returnId: string): Promise<void> {
  try {
    const admin = createAdminClient()

    const [{ data: ret, error: retError }, { data: adminEmails, error: adminEmailsError }] =
      await Promise.all([
        admin.from('returns').select(RETURN_COLUMNS).eq('id', returnId).maybeSingle(),
        admin.rpc('get_admin_emails'),
      ])

    if (retError || !ret) {
      console.error(
        `Devolución ${returnId}: no se pudo cargar para notificar a administradores:`,
        retError ?? 'no encontrada'
      )
      return
    }
    if (adminEmailsError) {
      console.error(
        `Devolución ${returnId}: no se pudieron cargar los correos de administradores:`,
        adminEmailsError
      )
      return
    }

    const row = ret as {
      id: string
      number: string
      order_id: string
      customer_name: string
      customer_email: string
      customer_phone: string
      pickup_address: string
      pickup_city: string
      pickup_department: string
      pickup_notes: string
      created_at: string
    }

    const recipients = ((adminEmails ?? []) as { email: string }[]).map((r) => r.email).filter(Boolean)
    if (recipients.length === 0) {
      console.error(`Devolución ${row.number}: no hay administradores con correo para notificar`)
      return
    }

    const [{ data: rawItems }, { data: orderRow }] = await Promise.all([
      admin.from('return_items').select(RETURN_ITEM_COLUMNS).eq('return_id', returnId),
      admin.from('orders').select('reference').eq('id', row.order_id).maybeSingle(),
    ])

    const itemRows = (rawItems ?? []) as RawReturnItem[]
    const comboIds = itemRows
      .filter((it) => it.product_type === 'combo' && it.product_id)
      .map((it) => it.product_id as string)
    const comboById = comboIds.length > 0 ? await getComboCompositions(comboIds) : new Map()

    const items: ReturnEmailItem[] = itemRows.map((it) => ({
      product_name: it.product_name,
      product_reference: it.product_reference,
      product_type: (it.product_type as 'tshirt' | 'cap' | 'combo' | undefined) ?? undefined,
      color: it.color,
      size: it.size,
      quantity: it.quantity,
      unit_price: it.unit_price,
      combo: it.product_type === 'combo' && it.product_id ? comboById.get(it.product_id) ?? null : undefined,
      reason: it.reason,
      reason_detail: it.reason_detail,
    }))

    const data = {
      id: row.id,
      number: row.number,
      orderReference: (orderRow?.reference as string | undefined) ?? null,
      customerName: row.customer_name,
      customerEmail: row.customer_email,
      customerPhone: row.customer_phone,
      createdAtLabel: `${formatOrderDate(row.created_at)} · ${formatOrderTime(row.created_at)}`,
      pickupAddress: row.pickup_address,
      pickupCity: row.pickup_city,
      pickupDepartment: row.pickup_department,
      pickupNotes: row.pickup_notes,
      items,
    }

    const results = await Promise.allSettled(
      recipients.map((email) =>
        sendAdminNewReturnEmail(email, data).then((result) => {
          if (!result.ok) {
            console.error(`Devolución ${row.number}: fallo notificando al admin ${email}:`, result.error)
          }
        })
      )
    )

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(`Devolución ${row.number}: excepción notificando a un admin:`, result.reason)
      }
    }
  } catch (err) {
    console.error(`Devolución ${returnId}: excepción al notificar a administradores:`, err)
  }
}
