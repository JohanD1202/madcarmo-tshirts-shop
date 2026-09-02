import { createClient } from '@/lib/supabase/server'
import { sanitizeIlikeSearchTerm } from '@/lib/utils/search_filter'
import { handleError, AppError } from '@/lib/errors/app_error'
import { RETURN_STATUS_VALUES } from '@/lib/returns/return_constants'
import { isValidReturnStatusTransition, validateReturnStatusChangeFields } from '@/lib/returns/return_status_rules'
import { getComboCompositions } from '@/lib/services/combos_service'
import type {
  AdminOrderItemCombo,
  CreateReturnParams,
  CreateReturnResult,
  ReturnableOrderItem,
  ReturnListItem,
  ReturnDetail,
  ReturnDetailItem,
  ReturnStatus,
  ReturnItemEvidence,
} from '@/types/database'

// Composición real de un Combo (Camisetas/Gorras, cantidad + referencia +
// color) resuelta EN VIVO contra `combo` por product_id — MISMA resolución
// que Admin → Pedidos / correos de pedido (getComboCompositions en
// combos_service.ts), nunca un segundo mapeo. Se aplica a las líneas de
// devolución con product_type === 'combo'; el resto queda igual.
async function attachReturnItemCombos<T extends { product_type: string; product_id: string | null }>(
  items: T[]
): Promise<(T & { combo?: AdminOrderItemCombo | null })[]> {
  const comboIds = items
    .filter((it) => it.product_type === 'combo' && it.product_id)
    .map((it) => it.product_id as string)
  if (comboIds.length === 0) {
    return items.map((it) => (it.product_type === 'combo' ? { ...it, combo: null } : it))
  }
  const byId = await getComboCompositions(comboIds)
  return items.map((it) =>
    it.product_type === 'combo' && it.product_id ? { ...it, combo: byId.get(it.product_id) ?? null } : it
  )
}

const EVIDENCE_BUCKET = 'return-evidence'
const SIGNED_URL_TTL_SECONDS = 60 * 60 // 1 h — se re-firma en cada render de servidor
const DEFAULT_PAGE_SIZE = 20

// ============================================================
// Lectura para el asistente (Mi Cuenta → Solicitar devolución)
// ============================================================
// Pasa por la RPC get_returnable_order_items (SECURITY DEFINER): devuelve las
// líneas del pedido SOLO si es del usuario autenticado y está 'delivered',
// con made_to_order resuelto y la cantidad ya comprometida en otras
// devoluciones.
export async function getReturnableOrderItems(orderId: string): Promise<ReturnableOrderItem[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_returnable_order_items', { p_order_id: orderId })
  handleError(error)
  return attachReturnItemCombos((data ?? []) as ReturnableOrderItem[])
}

// ============================================================
// Creación (asistente → única vía: RPC create_return)
// ============================================================
export async function createReturn(params: CreateReturnParams): Promise<CreateReturnResult> {
  const supabase = await createClient()

  const pItems = params.items.map((item) => ({
    order_item_id: item.orderItemId,
    quantity: item.quantity,
    reason: item.reason,
    reason_detail: item.reasonDetail,
  }))

  const pEvidence: Record<string, string[]> = {}
  for (const item of params.items) {
    if (item.evidencePaths.length > 0) pEvidence[item.orderItemId] = item.evidencePaths
  }

  const { data, error } = await supabase.rpc('create_return', {
    p_order_id: params.orderId,
    p_items: pItems,
    p_pickup_address: params.pickupAddress,
    p_pickup_city: params.pickupCity,
    p_pickup_department: params.pickupDepartment,
    p_pickup_notes: params.pickupNotes,
    p_evidence: pEvidence,
  })

  handleError(error)

  const row = Array.isArray(data) ? data[0] : data
  if (!row?.number || !row?.id) {
    throw new AppError('No se pudo registrar la solicitud de devolución', 'RETURN_CREATE_FAILED')
  }
  return { id: row.id as string, number: row.number as string }
}

// ============================================================
// Mi Cuenta → Mis devoluciones
// ============================================================
const LIST_SELECT = 'id, number, order_id, customer_name, status, created_at, return_items(count)'

type RawListRow = {
  id: string
  number: string
  order_id: string
  customer_name: string
  status: ReturnStatus
  created_at: string
  return_items: { count: number }[] | null
}

async function attachOrderReferences<T extends { order_id: string }>(
  rows: T[]
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.order_id))]
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.from('orders').select('id, reference').in('id', ids)
  handleError(error)
  return new Map((data ?? []).map((o) => [o.id as string, o.reference as string]))
}

function toListItem(row: RawListRow, refs: Map<string, string>): ReturnListItem {
  return {
    id: row.id,
    number: row.number,
    order_id: row.order_id,
    customer_name: row.customer_name,
    status: row.status,
    created_at: row.created_at,
    order_reference: refs.get(row.order_id) ?? null,
    items_count: row.return_items?.[0]?.count ?? 0,
  }
}

// RLS "customer sees own returns" (profile_id = auth.uid()) ya restringe
// esto al dueño de la sesión; el .eq es además explícito.
export async function getReturnsByProfile(profileId: string): Promise<ReturnListItem[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('returns')
    .select(LIST_SELECT)
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })
  handleError(error)

  const rows = (data ?? []) as RawListRow[]
  const refs = await attachOrderReferences(rows)
  return rows.map((r) => toListItem(r, refs))
}

// ============================================================
// Detalle (Mi Cuenta y Panel Admin comparten la forma)
// ============================================================
const DETAIL_SELECT =
  '*, return_items(*, return_item_evidence(*)), return_status_history(*)'

type RawDetailRow = Record<string, unknown> & {
  id: string
  order_id: string
  return_items: (Record<string, unknown> & {
    id: string
    return_item_evidence: { id: string; return_item_id: string; storage_path: string }[] | null
  })[]
  return_status_history: Record<string, unknown>[]
}

async function buildDetail(row: RawDetailRow): Promise<ReturnDetail> {
  const supabase = await createClient()

  // Referencia del pedido (no es columna de returns).
  const { data: orderRow } = await supabase
    .from('orders')
    .select('reference')
    .eq('id', row.order_id)
    .maybeSingle()

  // Composición de Combo por línea (product_type === 'combo'), resuelta EN
  // VIVO — misma lógica que Admin → Pedidos / correos, ver
  // attachReturnItemCombos.
  const rawItems = (row.return_items ?? []) as (RawDetailRow['return_items'][number] &
    { product_type?: string; product_id?: string | null })[]
  const comboByItemId = new Map<string, AdminOrderItemCombo | null>()
  const comboRows = rawItems.filter((it) => it.product_type === 'combo' && it.product_id)
  if (comboRows.length > 0) {
    const byProductId = await getComboCompositions(comboRows.map((it) => it.product_id as string))
    for (const it of comboRows) comboByItemId.set(it.id, byProductId.get(it.product_id as string) ?? null)
  }

  // Firma las evidencias. createSignedUrl falla silenciosamente si la ruta
  // no existe / sin permiso -> signed_url null, la UI muestra "no disponible".
  const items = await Promise.all(
    rawItems.map(async (item) => {
      const evidence: ReturnItemEvidence[] = await Promise.all(
        (item.return_item_evidence ?? []).map(async (ev) => {
          const { data: signed } = await supabase.storage
            .from(EVIDENCE_BUCKET)
            .createSignedUrl(ev.storage_path, SIGNED_URL_TTL_SECONDS)
          return {
            id: ev.id,
            return_item_id: ev.return_item_id,
            storage_path: ev.storage_path,
            signed_url: signed?.signedUrl ?? null,
          }
        })
      )
      const { return_item_evidence: _drop, ...rest } = item
      void _drop
      return {
        ...(rest as unknown as ReturnDetailItem),
        evidence,
        combo: item.product_type === 'combo' ? comboByItemId.get(item.id) ?? null : undefined,
      }
    })
  )

  const history = [...(row.return_status_history ?? [])].sort(
    (a, b) => new Date(a.created_at as string).getTime() - new Date(b.created_at as string).getTime()
  ) as ReturnDetail['history']

  const { return_items: _ri, return_status_history: _rh, ...base } = row
  void _ri
  void _rh

  return {
    ...(base as unknown as ReturnDetail),
    order_reference: (orderRow?.reference as string | undefined) ?? null,
    items,
    history,
  }
}

export async function getReturnDetailForProfile(
  profileId: string,
  id: string
): Promise<ReturnDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('returns')
    .select(DETAIL_SELECT)
    .eq('id', id)
    .eq('profile_id', profileId)
    .maybeSingle()
  handleError(error)
  if (!data) return null
  return buildDetail(data as RawDetailRow)
}

// ============================================================
// Panel Admin — listado
// ============================================================
export type AdminReturnsFilters = { search?: string; status?: ReturnStatus }
export type AdminReturnsPageResult = { items: ReturnListItem[]; total: number }

// SEGURIDAD (Fase 2 · M3): término saneado con allowlist estricta antes de
// interpolarlo en el filtro `.or()` de PostgREST. null si queda vacío.
function buildReturnsSearchFilter(search: string): string | null {
  const term = sanitizeIlikeSearchTerm(search)
  if (!term) return null
  return `number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_email.ilike.%${term}%`
}

// RLS "admin manages all returns" (is_admin()) deja que el cliente de sesión
// de un admin lea todo — mismo enfoque que getAdminPqrsfPage.
export async function getAdminReturnsPage(
  filters: AdminReturnsFilters,
  params: { page?: number; pageSize?: number } = {}
): Promise<AdminReturnsPageResult> {
  const supabase = await createClient()
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  let query = supabase
    .from('returns')
    .select(LIST_SELECT, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)

  if (filters.status) query = query.eq('status', filters.status)
  const searchFilter = filters.search?.trim() ? buildReturnsSearchFilter(filters.search.trim()) : null
  if (searchFilter) query = query.or(searchFilter)

  const { data, error, count } = await query
  handleError(error)

  const rows = (data ?? []) as RawListRow[]
  const refs = await attachOrderReferences(rows)
  return { items: rows.map((r) => toListItem(r, refs)), total: count ?? 0 }
}

export async function getAdminReturnDetail(id: string): Promise<ReturnDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('returns').select(DETAIL_SELECT).eq('id', id).maybeSingle()
  handleError(error)
  if (!data) return null
  return buildDetail(data as RawDetailRow)
}

// ============================================================
// Panel Admin — gestión
// ============================================================
export type ReturnAdminFields = {
  note?: string
  trackingNumber?: string
  carrierInfo?: string
  pickupScheduledAt?: string
  inspectionNotes?: string
  refundAmount?: number
  refundMethod?: string
  refundReference?: string
}

// Cambio de estado + campos asociados. Solo campos de gestión son mutables
// (trigger prevent_returns_frozen_change) y solo hacia adelante (trigger
// returns_prevent_status_regression + este check). La autorización la hace
// requireAdmin() en la Server Action.
export async function updateReturnStatus(
  id: string,
  status: ReturnStatus,
  fields: ReturnAdminFields = {}
): Promise<void> {
  if (!RETURN_STATUS_VALUES.includes(status)) {
    throw new AppError('Estado de devolución inválido', 'INVALID_RETURN_STATUS')
  }

  const supabase = await createClient()
  const { data: current, error: currentError } = await supabase
    .from('returns')
    .select('status, admin_notes')
    .eq('id', id)
    .maybeSingle()
  handleError(currentError)
  if (!current) throw new AppError('Devolución no encontrada', 'RETURN_NOT_FOUND', 404)

  const currentStatus = (current as { status: ReturnStatus }).status
  const isTransition = currentStatus !== status

  if (isTransition && !isValidReturnStatusTransition(currentStatus, status)) {
    throw new AppError(
      'No se puede retroceder ni saltar el estado de una devolución: el flujo solo avanza.',
      'INVALID_RETURN_STATUS_TRANSITION'
    )
  }

  const fieldError = validateReturnStatusChangeFields(status, {
    trackingNumber: fields.trackingNumber,
    carrierInfo: fields.carrierInfo,
    refundAmount: fields.refundAmount,
    refundMethod: fields.refundMethod,
    note: fields.note,
  })
  if (fieldError) throw new AppError(fieldError, 'RETURN_STATUS_FIELDS_MISSING')

  const patch: Record<string, unknown> = {}
  if (isTransition) patch.status = status

  if (fields.trackingNumber?.trim()) patch.tracking_number = fields.trackingNumber.trim()
  if (fields.carrierInfo?.trim()) patch.carrier_info = fields.carrierInfo.trim()
  if (fields.pickupScheduledAt) patch.pickup_scheduled_at = fields.pickupScheduledAt
  // Nota de inspección: la explícita si viene; si no, la nota del avance
  // (obligatoria para aceptada_y_reembolsada, no_aceptada histórico y un
  // rechazo TRAS la inspección física) también queda en inspection_notes
  // para que el detalle la muestre en su sección propia. Un rechazo desde
  // "En revisión" (sin paquete recibido) NO es una nota de inspección: solo
  // va a admin_notes + historial + correo.
  const isPostInspectionReject = status === 'rechazada' && currentStatus === 'recibida'
  const inspectionNote = fields.inspectionNotes?.trim() || (
    (status === 'aceptada_y_reembolsada' || status === 'no_aceptada' || isPostInspectionReject)
      ? fields.note?.trim()
      : undefined
  )
  if (inspectionNote) patch.inspection_notes = inspectionNote
  if (fields.refundMethod?.trim()) patch.refund_method = fields.refundMethod.trim()
  if (fields.refundReference?.trim()) patch.refund_reference = fields.refundReference.trim()
  if (fields.refundAmount != null && !Number.isNaN(fields.refundAmount)) {
    patch.refund_amount = fields.refundAmount
  }

  // Sellos automáticos por estado destino.
  if (status === 'recibida') patch.received_at = new Date().toISOString()
  if (status === 'no_aceptada') patch.inspection_result = 'no_aceptada'
  // Rechazo TRAS la inspección física (viene de 'recibida'): además del
  // estado, sella el resultado de inspección para que el detalle muestre la
  // sección "Inspección y reembolso" (mismo efecto que tenía 'no_aceptada').
  // Un rechazo desde 'en_revision' NO sella inspección (nunca hubo paquete).
  if (isPostInspectionReject) patch.inspection_result = 'no_aceptada'
  // "Aceptada y reembolsada" combina los sellos que antes hacían 'aceptada'
  // y 'reembolsada': resultado de inspección + fecha de reembolso.
  if (status === 'aceptada_y_reembolsada') {
    patch.inspection_result = 'aceptada'
    patch.refunded_at = new Date().toISOString()
  }

  if (fields.note?.trim()) {
    const prev = (current as { admin_notes: string }).admin_notes ?? ''
    const stamp = new Date().toISOString()
    patch.admin_notes = prev ? `${prev}\n\n[${stamp}] ${fields.note.trim()}` : `[${stamp}] ${fields.note.trim()}`
  }

  if (Object.keys(patch).length === 0) return // no-op

  const { error } = await supabase.from('returns').update(patch).eq('id', id)
  handleError(error)
}

// Edición de observaciones sin cambio de estado (reemplaza admin_notes).
export async function saveReturnAdminNotes(id: string, notes: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('returns').update({ admin_notes: notes }).eq('id', id)
  handleError(error)
}
