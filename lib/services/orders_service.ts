import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleError, AppError } from '@/lib/errors/app_error'
import { ORDER_STATUS_VALUES, ORDER_STATUS_LABELS } from '@/lib/constants/order_status'
import { isValidOrderStatusTransition, validateOrderStatusChangeFields } from '@/lib/orders/order_status_rules'
import { getCombo } from '@/lib/services/combos_service'
import type {
  AdminOrderListItem,
  AdminOrderDetail,
  AdminOrderItem,
  AdminOrderItemCombo,
  OrderStatus,
  OrderPaymentStatus,
  PublicOrderDetail,
  MyOrderListItem,
  MyOrderItem,
  MyOrderWithItems,
} from '@/types/database'

const DEFAULT_PAGE_SIZE = 20

const LIST_COLUMNS = 'id, reference, created_at, customer_name, customer_phone, total, status'

export type AdminOrdersFilters = {
  search?: string
  status?: OrderStatus
  paymentStatus?: OrderPaymentStatus
}

export type AdminOrdersPageParams = { page: number; pageSize: number }

export type AdminOrdersPageResult = { items: AdminOrderListItem[]; total: number }

// El buscador matchea referencia, nombre, documento y teléfono del
// comprador — todos congelados directamente en `orders` (ver
// checkout_database_refactor.sql / orders_payment_structure_improvement.sql),
// sin necesidad de un join a `profiles`. La coma se escapa por el mismo
// motivo que en tshirts_datasource_impl.ts: `.or()` la usa como separador de
// condiciones a nivel de PostgREST, y sin escapar un término con coma
// cortaría el filtro en condiciones inválidas en vez de buscarse literalmente.
function buildOrdersSearchFilter(search: string): string {
  const term = search.replace(/,/g, '\\,')
  return `reference.ilike.%${term}%,customer_name.ilike.%${term}%,customer_document.ilike.%${term}%,customer_phone.ilike.%${term}%`
}

type OrderPaymentSummary = { status: OrderPaymentStatus; provider: string | null }

// `payment` es una tabla con drift (nunca se creó con un CREATE TABLE
// versionado) y no hay certeza de que PostgREST tenga detectada una relación
// embebible hacia `orders`, así que estado + proveedor de pago se resuelven
// con UNA sola consulta por LOTE (`.in('order_id', ids)`) en vez de un embed
// o una consulta por fila — nunca N+1. `provider` viaja en la misma consulta
// que `status` (no una segunda) para alimentar tanto PaymentStatusBadge como
// la columna "Método de pago" (ver OrdersTable) sin duplicar el roundtrip.
async function getPaymentSummaryByOrderIds(orderIds: string[]): Promise<Map<string, OrderPaymentSummary>> {
  if (orderIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data, error } = await supabase.from('payment').select('order_id, status, provider').in('order_id', orderIds)

  handleError(error)

  return new Map(
    (data ?? []).map((row) => [
      row.order_id as string,
      { status: row.status as OrderPaymentStatus, provider: row.provider as string | null },
    ])
  )
}

// Ids de pedidos cuyo pago tiene el estado indicado — usado por el filtro
// "Estado del pago" (ver AdminOrdersFilterForm), que vive en `payment`, una
// tabla distinta de `orders`.
async function getOrderIdsWithPaymentStatus(paymentStatus: OrderPaymentStatus): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('payment').select('order_id').eq('status', paymentStatus)

  handleError(error)

  return (data ?? []).map((row) => row.order_id as string)
}

// Listado paginado para /admin/pedidos, más recientes primero.
export async function getAdminOrdersPage(
  filters: AdminOrdersFilters,
  params: Partial<AdminOrdersPageParams> = {}
): Promise<AdminOrdersPageResult> {
  const supabase = await createClient()
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  // Resuelto ANTES de la query principal (no en paralelo): si no hay ningún
  // pedido con ese estado de pago, evita una consulta a `orders` que de
  // todas formas devolvería vacío.
  let paymentOrderIds: string[] | null = null
  if (filters.paymentStatus) {
    paymentOrderIds = await getOrderIdsWithPaymentStatus(filters.paymentStatus)
    if (paymentOrderIds.length === 0) return { items: [], total: 0 }
  }

  let query = supabase.from('orders').select(LIST_COLUMNS, { count: 'exact' })

  if (filters.search) query = query.or(buildOrdersSearchFilter(filters.search))
  if (filters.status) query = query.eq('status', filters.status)
  if (paymentOrderIds !== null) query = query.in('id', paymentOrderIds)

  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, to)

  handleError(error)

  const orders = (data ?? []) as Omit<AdminOrderListItem, 'payment_status' | 'payment_provider'>[]
  const paymentByOrder = await getPaymentSummaryByOrderIds(orders.map((order) => order.id))

  const items: AdminOrderListItem[] = orders.map((order) => ({
    ...order,
    payment_status: paymentByOrder.get(order.id)?.status ?? null,
    payment_provider: paymentByOrder.get(order.id)?.provider ?? null,
  }))

  return { items, total: count ?? 0 }
}

const DETAIL_COLUMNS = `
  id, reference, created_at, updated_at, status,
  subtotal, discount, newsletter_discount, newsletter_discount_percentage, shipping_cost, total, currency, delivery_method,
  customer_name, customer_email, customer_document, customer_phone,
  recipient_name, recipient_document_type, recipient_document_number,
  shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
  tracking_number, carrier_info,
  paid_at, delivered_at, cancelled_at, refunded_at
`

// product_reference es la copia CONGELADA de tshirt.reference/cap.reference
// al momento de compra (ver
// 20260808000000_order_items_product_reference.sql) — existe en el
// esquema desde 20260802000000, pero create_checkout_order solo la
// puebla desde esa migración en adelante. Para pedidos creados antes de
// eso (product_reference queda NULL) se hace fallback consultando la
// tabla tshirt por product_id en un segundo paso (nunca un embed
// PostgREST product_id->tshirt: esa FK se eliminó en
// 20260828000004_order_items_product_type.sql para que product_id pueda
// apuntar también a cap.id). Todo pedido con product_reference NULL es,
// por construcción, anterior a que Gorras existiera en el checkout — así
// que el fallback solo necesita mirar `tshirt`, nunca `cap`.
const ITEM_COLUMNS = 'id, product_name, color, size, image_url, quantity, unit_price, product_reference, product_id, product_type'

async function resolveLegacyTshirtReferences(productIds: string[]): Promise<Map<string, string>> {
  if (productIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data, error } = await supabase.from('tshirt').select('id, reference').in('id', productIds)

  handleError(error)

  return new Map((data ?? []).map((row) => [row.id as string, row.reference as string]))
}

// Composición REAL y ACTUAL de cada Combo comprado, resuelta en vivo (ver
// AdminOrderItemCombo en types/database.ts) — un item de order_items con
// product_type='combo' congela el nombre/referencia/precio del propio
// Combo (como cualquier otro item), pero nunca su composición, así que se
// resuelve acá contra `combo` por product_id (= combo.id para una línea de
// Combo). Reutiliza getCombo (combos_service.ts) — el mismo dato/shape que
// ya usa Admin → Combos y la ficha pública, ningún query nuevo. Deduplicado
// por id (un pedido con varias líneas del mismo Combo, o un Combo repetido
// entre líneas, solo se resuelve una vez); Promise.all porque cada
// getCombo es independiente. Combo eliminado tras la compra -> null (nunca
// lanza, el resto del pedido se sigue mostrando).
async function resolveOrderComboDetails(comboIds: string[]): Promise<Map<string, AdminOrderItemCombo | null>> {
  const uniqueIds = Array.from(new Set(comboIds))
  if (uniqueIds.length === 0) return new Map()

  const combos = await Promise.all(uniqueIds.map((comboId) => getCombo(comboId)))

  return new Map(
    uniqueIds.map((comboId, index) => {
      const combo = combos[index]
      if (!combo) return [comboId, null]

      return [
        comboId,
        {
          tshirtItems: combo.combo_tshirt_items.map((item) => ({
            id: item.id,
            name: item.tshirt.name,
            reference: item.tshirt.reference,
            quantity: item.quantity,
            color: item.color,
          })),
          capItems: combo.combo_cap_items.map((item) => ({
            id: item.id,
            name: item.cap.name,
            reference: item.cap.reference,
            quantity: item.quantity,
            color: item.cap.color,
            color_hex: item.cap.color_hex,
          })),
        },
      ]
    })
  )
}

const PAYMENT_COLUMNS = `
  id, status, provider, method, amount, currency, provider_transaction_id,
  external_reference, payment_method_detail, failure_reason, provider_fee,
  net_amount, checkout_session_id, payment_date, refunded_at
`

type OrderItemRow = AdminOrderItem & { product_id: string | null }

// Resuelve un lote de order_items "crudos" (tal como los devuelve
// PostgREST o la RPC get_order_tracking) al mismo AdminOrderItem[]
// enriquecido — fallback de referencia legacy + composición real de Combo
// (ver resolveLegacyTshirtReferences/resolveOrderComboDetails más abajo).
// ÚNICA función que hace esta resolución: tanto getAdminOrder (panel admin)
// como getOrderTracking (/rastrear-pedido, público) la reutilizan tal
// cual — ninguna reimplementa el fallback de referencia ni la composición
// de Combo por su cuenta. `product_id` es de uso interno acá (nunca se
// filtra al resultado final: AdminOrderItem no tiene ese campo).
async function resolveOrderItemsDetail(rawItems: OrderItemRow[]): Promise<AdminOrderItem[]> {
  const legacyProductIds = rawItems
    .filter((row) => !row.product_reference && row.product_id)
    .map((row) => row.product_id as string)
  const legacyReferences = await resolveLegacyTshirtReferences(legacyProductIds)

  const comboProductIds = rawItems
    .filter((row) => row.product_type === 'combo' && row.product_id)
    .map((row) => row.product_id as string)
  const comboDetailsById = await resolveOrderComboDetails(comboProductIds)

  return rawItems.map((row) => ({
    id: row.id,
    product_name: row.product_name,
    color: row.color,
    size: row.size,
    image_url: row.image_url,
    quantity: row.quantity,
    unit_price: row.unit_price,
    product_reference: row.product_reference ?? (row.product_id ? legacyReferences.get(row.product_id) ?? null : null),
    product_type: row.product_type,
    combo: row.product_type === 'combo' && row.product_id ? (comboDetailsById.get(row.product_id) ?? null) : undefined,
  }))
}

// Ficha de /admin/pedidos/[id]: pedido + items + pago, resuelto en 3
// consultas independientes en paralelo (no secuenciales, no N+1) — items y
// payment no dependen del resultado de la consulta de orders.
export async function getAdminOrder(id: string): Promise<AdminOrderDetail | null> {
  const supabase = await createClient()

  const [orderRes, itemsRes, paymentRes] = await Promise.all([
    supabase.from('orders').select(DETAIL_COLUMNS).eq('id', id).maybeSingle(),
    supabase.from('order_items').select(ITEM_COLUMNS).eq('order_id', id),
    // limit(1): un pedido tiene a lo sumo un payment real hoy (creado por
    // create_checkout_order). Si el futuro flujo de pagos permitiera
    // reintentos con varias filas, se muestra la primera en vez de fallar.
    supabase.from('payment').select(PAYMENT_COLUMNS).eq('order_id', id).limit(1),
  ])

  handleError(orderRes.error)
  handleError(itemsRes.error)
  handleError(paymentRes.error)

  if (!orderRes.data) return null

  const rawItems = (itemsRes.data ?? []) as unknown as OrderItemRow[]
  const items = await resolveOrderItemsDetail(rawItems)

  return {
    ...(orderRes.data as Omit<AdminOrderDetail, 'items' | 'payment'>),
    items,
    payment: (paymentRes.data?.[0] ?? null) as AdminOrderDetail['payment'],
  }
}

// Ficha pública de /rastrear-pedido: una sola llamada a la RPC
// get_order_tracking (ver
// 20260805010000_public_order_tracking_require_document.sql /
// 20260914000000_public_order_tracking_item_details.sql), que corre
// SECURITY DEFINER y valida reference + customerDocument en una única
// consulta — nunca busca primero por referencia sola, para no filtrar
// (por respuesta o temporización) cuál de los dos datos falló. Devuelve
// únicamente el whitelist de columnas seguras para el comprador (nunca
// profile_id/ids internos/payment/dirección exacta) — a diferencia de
// getAdminOrder, esta consulta debe funcionar para un visitante sin
// sesión, y la policy "customer sees own orders" de `orders` no lo
// permitiría con un SELECT directo.
//
// items: la RPC ya incluye product_reference/product_type/product_id por
// item (mismas columnas "crudas" que consulta getAdminOrder) — se resuelven
// acá con la MISMA resolveOrderItemsDetail (fallback de referencia legacy +
// composición real de Combo), nunca una segunda implementación de esa
// lógica. `product_id` queda fuera del resultado final (AdminOrderItem no
// lo tiene) — solo se usó puertas adentro para resolver el Combo.
export async function getOrderTracking(reference: string, customerDocument: string): Promise<PublicOrderDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_order_tracking', {
    p_reference: reference,
    p_customer_document: customerDocument,
  })

  handleError(error)
  if (!data) return null

  const raw = data as Omit<PublicOrderDetail, 'items'> & { items: OrderItemRow[] }
  const items = await resolveOrderItemsDetail(raw.items ?? [])

  return { ...raw, items }
}

const MY_ORDER_ITEM_COLUMNS = 'id, order_id, product_name, color, size, image_url, quantity, unit_price'

// Productos de un lote de pedidos del usuario, en UNA sola query (mismo
// patrón que getPaymentSummaryByOrderIds: nunca N+1). La policy "customer
// sees own order items" (checkout_database_refactor.sql, subquery a orders
// por profile_id) ya restringe esto al dueño de la sesión — no hace falta
// admin client, el cliente normal autenticado alcanza.
async function getOrderItemsByOrderIds(orderIds: string[]): Promise<Map<string, MyOrderItem[]>> {
  if (orderIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data, error } = await supabase.from('order_items').select(MY_ORDER_ITEM_COLUMNS).in('order_id', orderIds)

  handleError(error)

  const itemsByOrder = new Map<string, MyOrderItem[]>()
  for (const row of (data ?? []) as (MyOrderItem & { order_id: string })[]) {
    const { order_id, ...item } = row
    const list = itemsByOrder.get(order_id) ?? []
    list.push(item)
    itemsByOrder.set(order_id, list)
  }
  return itemsByOrder
}

// Listado de /mi-cuenta/pedidos: pedidos del usuario autenticado con sus
// productos, más recientes primero. La policy "customer sees own orders"
// (ver checkout_database_refactor.sql, profile_id = auth.uid()) ya
// restringe esto al dueño de la sesión; el .eq de abajo es además
// explícito, mismo criterio que getAddressesByProfile.
export async function getOrdersByProfile(profileId: string): Promise<MyOrderWithItems[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('orders')
    .select('id, reference, created_at, status, total')
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })

  handleError(error)

  const orders = (data ?? []) as MyOrderListItem[]
  const itemsByOrder = await getOrderItemsByOrderIds(orders.map((order) => order.id))

  return orders.map((order) => ({ ...order, items: itemsByOrder.get(order.id) ?? [] }))
}

// Solo para la vista previa optimista del checkout (ver
// getNewsletterCheckoutBenefitAction en lib/actions/newsletter_actions.ts):
// NUNCA la fuente de verdad de "ya realizó su primera compra" — esa
// verificación real y definitiva vuelve a ejecutarse dentro de
// create_checkout_order (SECURITY DEFINER, ver
// 20260821000000_newsletter_first_purchase_discount.sql) al momento de
// crear el pedido, sin importar lo que esta función haya devuelto antes.
//
// paid_at IS NOT NULL, no payment.status = 'approved': paid_at se fija UNA
// SOLA VEZ (trigger sync_orders_paid_at_from_payment) y nunca se limpia,
// así que sigue siendo verdad aunque el pago se reembolse después
// (payment.status pasa a 'refunded') — una compra reembolsada SIGUE
// contando como "ya realizó su primera compra" (decisión explícita, ver
// cabecera de la migración: evita que reembolsar y volver a comprar sea
// una forma trivial de reutilizar el beneficio indefinidamente). Si
// llegara a consultarse directamente payment.status = 'approved' en vez de
// paid_at, un pedido reembolsado dejaría de contar — exactamente el
// resultado que NO se quiere.
//
// createAdminClient(), no el cliente de sesión: la policy "customer sees
// own orders" (profile_id = auth.uid()) impediría consultar el historial de
// CUALQUIER correo (incluido el de un invitado sin sesión) — necesario acá
// porque el comprador que está tipeando su correo en el checkout no
// necesariamente tiene sesión iniciada como ese correo.
export async function hasPaidOrderForEmail(email: string): Promise<boolean> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) return false

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('orders')
    .select('id')
    .ilike('customer_email', normalizedEmail)
    .not('paid_at', 'is', null)
    .limit(1)

  handleError(error)

  return (data ?? []).length > 0
}

export type UpdateOrderStatusFields = { trackingNumber?: string; carrierInfo?: string }

// id de la fila de order_status_history que quedó registrada por ESTE
// cambio (la escribe sola el trigger log_order_status_history, ver
// checkout_database_refactor.sql — corre de forma síncrona dentro del mismo
// UPDATE, así que ya existe en cuanto este UPDATE resuelve). La usa
// sendOrderStatusChangeNotification (lib/notifications/order_notifications_service.ts)
// para reclamar la notificación de ESTA transición puntual, no del pedido
// en general.
export type UpdateOrderStatusResult = { historyId: string }

// Cambia el estado de un pedido, validando la transición contra
// ORDER_STATUS_TRANSITIONS (ver lib/orders/order_status_rules.ts — única
// fuente de verdad, misma que usa el select del admin) y, si el destino es
// 'shipped', los campos de tracking obligatorios (ver requisito "Empacado ->
// Enviado"). updated_at se actualiza solo (trigger set_orders_updated_at) —
// no hace falta tocarlo acá.
export async function updateOrderStatus(
  id: string,
  status: OrderStatus,
  fields?: UpdateOrderStatusFields
): Promise<UpdateOrderStatusResult> {
  if (!ORDER_STATUS_VALUES.includes(status)) {
    throw new AppError('Estado de pedido inválido', 'INVALID_ORDER_STATUS')
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('orders')
    .select('status')
    .eq('id', id)
    .maybeSingle()

  handleError(currentError)
  if (!current) throw new AppError('Pedido no encontrado', 'ORDER_NOT_FOUND', 404)

  const currentStatus = current.status as OrderStatus
  if (!isValidOrderStatusTransition(currentStatus, status)) {
    throw new AppError(
      `No se puede pasar un pedido de "${ORDER_STATUS_LABELS[currentStatus]}" a "${ORDER_STATUS_LABELS[status]}"`,
      'INVALID_ORDER_STATUS_TRANSITION'
    )
  }

  const fieldsError = validateOrderStatusChangeFields(status, {
    trackingNumber: fields?.trackingNumber,
    carrierInfo: fields?.carrierInfo,
  })
  if (fieldsError) throw new AppError(fieldsError, 'MISSING_ORDER_STATUS_FIELDS')

  const updatePayload: Record<string, string> = { status }
  if (status === 'shipped') {
    updatePayload.tracking_number = fields!.trackingNumber!.trim()
    updatePayload.carrier_info = fields!.carrierInfo!.trim()
  }

  const { error } = await supabase.from('orders').update(updatePayload).eq('id', id)
  handleError(error)

  // order_status_history no tiene UNIQUE(order_id, status) — un pedido
  // podría en teoría (no en este flujo, pero el trigger no lo impide)
  // repetir estado; created_at DESC + limit 1 siempre agarra la fila que
  // ESTE UPDATE acaba de crear, nunca una anterior.
  const { data: historyRow, error: historyError } = await supabase
    .from('order_status_history')
    .select('id')
    .eq('order_id', id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  handleError(historyError)
  if (!historyRow) throw new AppError('No se pudo registrar el cambio de estado', 'ORDER_STATUS_HISTORY_MISSING')

  return { historyId: historyRow.id as string }
}
