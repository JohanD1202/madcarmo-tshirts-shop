import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleError, AppError } from '@/lib/errors/app_error'
import { ORDER_STATUS_VALUES } from '@/lib/constants/order_status'
import type { AdminOrderListItem, AdminOrderDetail, OrderStatus, OrderPaymentStatus, PublicOrderDetail, MyOrderListItem, MyOrderItem, MyOrderWithItems } from '@/types/database'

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
  paid_at, delivered_at, cancelled_at, refunded_at
`

// product_reference es la copia CONGELADA de tshirt.reference al momento
// de compra (ver 20260808000000_order_items_product_reference.sql) —
// existe en el esquema desde 20260802000000, pero create_checkout_order
// solo la puebla desde esa migración en adelante. Para pedidos creados
// antes de eso (product_reference queda NULL) se hace fallback embebiendo
// la tabla tshirt vía la FK real order_items.product_id -> tshirt.id
// (mismo patrón PostgREST que category_ids/tag_ids embebidos en
// tshirts_datasource_impl.ts), trayendo la referencia VIGENTE del
// producto en la misma consulta — sin N+1 ni segunda ida a la base. Si el
// producto ya fue eliminado (product_id NULL), tshirt embebido llega null
// y no hay referencia que mostrar, tal como documenta la columna.
const ITEM_COLUMNS = 'id, product_name, color, size, image_url, quantity, unit_price, product_reference, product_id, tshirt:product_id(reference)'

const PAYMENT_COLUMNS = `
  id, status, provider, method, amount, currency, provider_transaction_id,
  external_reference, payment_method_detail, failure_reason, provider_fee,
  net_amount, checkout_session_id, payment_date, refunded_at
`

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

  type ItemRow = AdminOrderDetail['items'][number] & { tshirt: { reference: string } | null }
  const rawItems = (itemsRes.data ?? []) as unknown as ItemRow[]
  const items: AdminOrderDetail['items'] = rawItems.map((row) => ({
    id: row.id,
    product_name: row.product_name,
    color: row.color,
    size: row.size,
    image_url: row.image_url,
    quantity: row.quantity,
    unit_price: row.unit_price,
    product_reference: row.product_reference ?? row.tshirt?.reference ?? null,
  }))

  return {
    ...(orderRes.data as Omit<AdminOrderDetail, 'items' | 'payment'>),
    items,
    payment: (paymentRes.data?.[0] ?? null) as AdminOrderDetail['payment'],
  }
}

// Ficha pública de /rastrear-pedido: una sola llamada a la RPC
// get_order_tracking (ver
// 20260805010000_public_order_tracking_require_document.sql), que corre
// SECURITY DEFINER y valida reference + customerDocument en una única
// consulta — nunca busca primero por referencia sola, para no filtrar
// (por respuesta o temporización) cuál de los dos datos falló. Devuelve
// únicamente el whitelist de columnas seguras para el comprador (nunca
// profile_id/ids internos/payment/dirección exacta) — a diferencia de
// getAdminOrder, esta consulta debe funcionar para un visitante sin
// sesión, y la policy "customer sees own orders" de `orders` no lo
// permitiría con un SELECT directo.
export async function getOrderTracking(reference: string, customerDocument: string): Promise<PublicOrderDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_order_tracking', {
    p_reference: reference,
    p_customer_document: customerDocument,
  })

  handleError(error)

  return (data as PublicOrderDetail | null) ?? null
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

// Cambia el estado de un pedido. order_status_history se llena solo (ver
// trigger log_order_status_history, checkout_database_refactor.sql) y
// updated_at también (trigger set_orders_updated_at) — no hace falta
// escribir ninguna otra tabla ni columna acá.
export async function updateOrderStatus(id: string, status: OrderStatus): Promise<void> {
  if (!ORDER_STATUS_VALUES.includes(status)) {
    throw new AppError('Estado de pedido inválido', 'INVALID_ORDER_STATUS')
  }

  const supabase = await createClient()
  const { error } = await supabase.from('orders').update({ status }).eq('id', id)

  handleError(error)
}
