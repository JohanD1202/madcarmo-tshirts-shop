import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { bogotaParts } from '@/lib/utils/bogota_time'
import { CAMPAIGN_TYPE_LABELS } from '@/lib/constants/campaign_types'
import type { Campaign, OrderStatus, ProductType } from '@/types/database'

import { getAdminOrdersPage } from '@/lib/services/orders_service'
import { getAdminStockProductsPage } from '@/lib/services/stock_service'
import { getAdminPqrsfPage } from '@/lib/services/pqrsf_service'
import { getAdminReturnsPage } from '@/lib/services/return_service'
import { getActiveCampaign, getCampaigns } from '@/lib/services/campaigns_service'
import { getDashboardStats, type DashboardStats } from '@/lib/services/dashboard_service'
import { RETURN_ACTIVE_STATUSES } from '@/lib/returns/return_constants'

import {
  resolveDashboardRange,
  type DashboardPeriod,
  type DashboardRange,
} from '@/lib/dashboard/dashboard_period'
import { toCustomerKey, type DashboardOrder, type DashboardOrderItem } from '@/lib/dashboard/dashboard_types'
import { computeKpis, firstTimeCustomerKeys, type DashboardKpis } from '@/lib/dashboard/dashboard_kpis'
import { buildSalesSeries, type SalesPoint } from '@/lib/dashboard/dashboard_sales_series'
import {
  buildSalesByType,
  buildTopProducts,
  type ProductRankSort,
  type SalesByType,
  type TopProduct,
} from '@/lib/dashboard/dashboard_products'
import { buildActivityFeed, type ActivityEvent } from '@/lib/dashboard/dashboard_activity'
import { buildAlerts, campaignsEndingSoon, type DashboardAlert } from '@/lib/dashboard/dashboard_alerts'
import { buildActiveCampaignSummary, type ActiveCampaignSummary } from '@/lib/dashboard/dashboard_campaign'

// ============================================================
// SOLO SERVIDOR. Orquestador ÚNICO del Dashboard de Admin.
// ============================================================
// El Dashboard RESUME, DETECTA y DA ACCESO RÁPIDO — no reemplaza ninguna
// sección. Este servicio:
//   · Reutiliza los servicios existentes para las alertas y las campañas
//     (getAdminOrdersPage / getAdminStockProductsPage / getAdminPqrsfPage /
//     getAdminReturnsPage / getCampaigns / getActiveCampaign) — sin reglas
//     de negocio nuevas.
//   · Añade UNA consulta agregada nueva (orders + order_items de la ventana)
//     porque ningún servicio existente calcula facturación, serie temporal,
//     top de productos ni ventas por tipo.
//   · Aísla cada sección con Promise.allSettled: si una falla, las demás se
//     renderizan igual (la página nunca queda en blanco).
//   · NO duplica Analytics (GA4/Search Console viven en /admin/analytics).

// Tope defensivo del anti-join de "clientes nuevos" (documentos/correos de
// compradores anteriores a la ventana). Dos columnas de texto; a la escala
// de esta tienda nunca se acerca al tope.
const PRIOR_CUSTOMERS_CAP = 100_000
// PostgREST corta las URLs largas: los ids de pedido para el `.in()` de
// order_items se piden por lotes.
const IN_CHUNK = 800

export type StoreServiceState = 'ok' | 'configured' | 'not_configured' | 'down'

export type StoreStatusItem = {
  id: string
  label: string
  state: StoreServiceState
  detail: string
}

export type DashboardCommercial = {
  ok: true
  kpis: DashboardKpis
  series: SalesPoint[]
  topProducts: Record<ProductRankSort, TopProduct[]>
  salesByType: SalesByType
  hasSales: boolean
}

export type DashboardData = {
  period: DashboardPeriod
  range: DashboardRange
  greeting: string
  generatedAt: string
  // Totales globales del catálogo y de administración (no dependen del
  // período). Reutiliza getDashboardStats() tal cual.
  overview: { ok: true; stats: DashboardStats } | { ok: false }
  commercial: DashboardCommercial | { ok: false }
  activity: { ok: true; events: ActivityEvent[] } | { ok: false }
  attention: { ok: true; alerts: DashboardAlert[] } | { ok: false }
  campaign: { ok: true; summary: ActiveCampaignSummary | null } | { ok: false }
  storeStatus: StoreStatusItem[]
}

// ---- Carga comercial (KPIs + serie + top productos + ventas por tipo) ----

type CommercialLoad = {
  kpis: DashboardKpis
  series: SalesPoint[]
  topProducts: Record<ProductRankSort, TopProduct[]>
  salesByType: SalesByType
  hasSales: boolean
  currentWindowOrders: DashboardOrder[]
  previousWindowOrders: DashboardOrder[]
  newCustomerEvents: { label: string; at: string }[]
}

type ServerClient = Awaited<ReturnType<typeof createClient>>

async function fetchOrderItems(
  supabase: ServerClient,
  orderIds: string[]
): Promise<DashboardOrderItem[]> {
  if (orderIds.length === 0) return []

  const items: DashboardOrderItem[] = []
  for (let i = 0; i < orderIds.length; i += IN_CHUNK) {
    const chunk = orderIds.slice(i, i + IN_CHUNK)
    const { data, error } = await supabase
      .from('order_items')
      .select('order_id, product_type, product_name, quantity, unit_price')
      .in('order_id', chunk)
    handleError(error)
    for (const row of data ?? []) {
      items.push({
        orderId: row.order_id as string,
        productType: (row.product_type as ProductType) ?? 'tshirt',
        productName: (row.product_name as string) ?? 'Producto',
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(row.unit_price) || 0,
      })
    }
  }
  return items
}

async function loadCommercial(range: DashboardRange): Promise<CommercialLoad> {
  const supabase = await createClient()

  const [windowRes, priorRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, created_at, total, status, customer_document, customer_email, customer_name')
      .gte('created_at', range.previousStart)
      .lt('created_at', range.now)
      .order('created_at', { ascending: true }),
    supabase
      .from('orders')
      .select('customer_document, customer_email')
      .lt('created_at', range.previousStart)
      .limit(PRIOR_CUSTOMERS_CAP),
  ])
  handleError(windowRes.error)
  handleError(priorRes.error)

  const nameByOrderId = new Map<string, string>()
  const windowOrders: DashboardOrder[] = (windowRes.data ?? []).map((row) => {
    const id = row.id as string
    const name = (row.customer_name as string | null)?.trim()
    if (name) nameByOrderId.set(id, name.split(/\s+/)[0])
    return {
      id,
      createdAt: row.created_at as string,
      total: Number(row.total) || 0,
      status: row.status as OrderStatus,
      customerKey: toCustomerKey({
        id,
        document: row.customer_document as string | null,
        email: row.customer_email as string | null,
      }),
    }
  })

  const priorKeys = new Set<string>()
  for (const row of priorRes.data ?? []) {
    const key = toCustomerKey({
      id: '',
      document: row.customer_document as string | null,
      email: row.customer_email as string | null,
    })
    if (!key.startsWith('order:')) priorKeys.add(key)
  }

  const currentWindowOrders = windowOrders.filter((o) => o.createdAt >= range.currentStart)
  const previousWindowOrders = windowOrders.filter((o) => o.createdAt < range.currentStart)

  const currentSaleIds = new Set(
    currentWindowOrders.filter((o) => o.status !== 'cancelled').map((o) => o.id)
  )
  const previousSaleIds = new Set(
    previousWindowOrders.filter((o) => o.status !== 'cancelled').map((o) => o.id)
  )

  const allItems = await fetchOrderItems(supabase, [
    ...currentSaleIds,
    ...previousSaleIds,
  ])
  const currentItems = allItems.filter((it) => currentSaleIds.has(it.orderId))
  const previousItems = allItems.filter((it) => previousSaleIds.has(it.orderId))

  const currentFirstKeys = firstTimeCustomerKeys(
    windowOrders,
    priorKeys,
    range.currentStart,
    range.now
  )
  const previousFirstKeys = firstTimeCustomerKeys(
    windowOrders,
    priorKeys,
    range.previousStart,
    range.currentStart
  )

  const emitted = new Set<string>()
  const newCustomerEvents: { label: string; at: string }[] = []
  for (const order of currentWindowOrders) {
    if (order.status === 'cancelled') continue
    if (!currentFirstKeys.has(order.customerKey) || emitted.has(order.customerKey)) continue
    emitted.add(order.customerKey)
    newCustomerEvents.push({ label: nameByOrderId.get(order.id) ?? '', at: order.createdAt })
  }

  const kpis = computeKpis({
    currentOrders: currentWindowOrders,
    previousOrders: previousWindowOrders,
    currentItems,
    previousItems,
    currentNewCustomers: currentFirstKeys.size,
    previousNewCustomers: previousFirstKeys.size,
  })

  return {
    kpis,
    series: buildSalesSeries(currentWindowOrders, range),
    topProducts: {
      unidades: buildTopProducts(currentItems, 'unidades'),
      facturacion: buildTopProducts(currentItems, 'facturacion'),
    },
    salesByType: buildSalesByType(currentItems),
    hasSales: currentSaleIds.size > 0,
    currentWindowOrders,
    previousWindowOrders,
    newCustomerEvents,
  }
}

// ---- Actividad reciente ----

// Cada sub-consulta de la actividad es best-effort: si una falla (p. ej. sin
// policy de lectura para esa tabla), simplemente no aporta eventos — el
// resto de la actividad se muestra igual.
async function safeRows<T>(build: () => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  try {
    const { data } = await build()
    return data ?? []
  } catch {
    return []
  }
}

async function loadActivity(): Promise<ActivityEvent[]> {
  const supabase = await createClient()

  const [orders, statusRows, returns, pqrsf] = await Promise.all([
    safeRows<{ reference: string; created_at: string }>(() =>
      supabase.from('orders').select('reference, created_at').order('created_at', { ascending: false }).limit(8)
    ),
    safeRows<{ order_id: string; status: OrderStatus; created_at: string }>(() =>
      supabase
        .from('order_status_history')
        .select('order_id, status, created_at')
        .order('created_at', { ascending: false })
        .limit(15)
    ),
    safeRows<{ number: string; created_at: string }>(() =>
      supabase.from('returns').select('number, created_at').order('created_at', { ascending: false }).limit(5)
    ),
    safeRows<{ radicado: string; created_at: string }>(() =>
      supabase.from('pqrsf').select('radicado, created_at').order('created_at', { ascending: false }).limit(5)
    ),
  ])

  let refByOrderId = new Map<string, string>()
  const historyOrderIds = [...new Set(statusRows.map((r) => r.order_id))]
  if (historyOrderIds.length > 0) {
    const rows = await safeRows<{ id: string; reference: string }>(() =>
      supabase.from('orders').select('id, reference').in('id', historyOrderIds)
    )
    refByOrderId = new Map(rows.map((r) => [r.id, r.reference]))
  }

  return buildActivityFeed(
    {
      newOrders: orders.map((r) => ({ reference: r.reference, at: r.created_at })),
      orderStatusChanges: statusRows
        .map((r) => ({ reference: refByOrderId.get(r.order_id) ?? '', status: r.status, at: r.created_at }))
        .filter((r) => r.reference),
      newCustomers: [],
      newReturns: returns.map((r) => ({ number: r.number, at: r.created_at })),
      newPqrsf: pqrsf.map((r) => ({ radicado: r.radicado, at: r.created_at })),
    },
    10
  )
}

// ---- Requiere atención ----

async function loadAttention(now: Date, campaigns: Campaign[]): Promise<DashboardAlert[]> {
  const zero = { items: [], total: 0 }
  const pick = <T extends { total: number }>(r: PromiseSettledResult<T>): number =>
    r.status === 'fulfilled' ? r.value.total : 0

  const [confirmed, packed, stock, pqrsfRecibida, pqrsfRevision, returns] = await Promise.allSettled([
    getAdminOrdersPage({ status: 'confirmed' }, { page: 1, pageSize: 1 }),
    getAdminOrdersPage({ status: 'packed' }, { page: 1, pageSize: 1 }),
    // UNA sola pasada por el agregado de inventario (reutiliza la lógica de
    // Admin → Stock): se cuentan low/out de esa misma respuesta.
    getAdminStockProductsPage({}, { page: 1, pageSize: 1000 }).catch(() => zero),
    getAdminPqrsfPage({ status: 'recibida' }, { page: 1, pageSize: 1 }),
    getAdminPqrsfPage({ status: 'en_revision' }, { page: 1, pageSize: 1 }),
    getAdminReturnsPage({}, { page: 1, pageSize: 200 }),
  ])

  const stockItems = stock.status === 'fulfilled' ? stock.value.items : []
  const lowStock = stockItems.filter((i) => i.is_low_stock && !i.is_out_of_stock).length
  const outOfStock = stockItems.filter((i) => i.is_out_of_stock).length

  const returnsItems = returns.status === 'fulfilled' ? returns.value.items : []
  const returnsPending = returnsItems.filter((r) =>
    RETURN_ACTIVE_STATUSES.includes(r.status)
  ).length

  return buildAlerts({
    ordersToPrepare: pick(confirmed),
    ordersToShip: pick(packed),
    lowStock,
    outOfStock,
    pqrsfUnanswered: pick(pqrsfRecibida) + pick(pqrsfRevision),
    returnsPending,
    campaignsEndingSoon: campaignsEndingSoon(campaigns, now).length,
  })
}

// ---- Estado de la tienda ----
// Honesto: la base de datos se verifica en vivo (con el resultado de la
// carga comercial); el resto refleja únicamente si las credenciales están
// presentes en el entorno — nunca se hace un ping al proveedor.

function buildStoreStatus(databaseOk: boolean): StoreStatusItem[] {
  const configured = (present: boolean): StoreServiceState => (present ? 'configured' : 'not_configured')

  return [
    {
      id: 'database',
      label: 'Base de datos',
      state: databaseOk ? 'ok' : 'down',
      detail: databaseOk ? 'Respondiendo con normalidad' : 'La última consulta falló',
    },
    {
      id: 'payments',
      label: 'Pagos (Wompi)',
      state: configured(Boolean(process.env.WOMPI_INTEGRITY_SECRET && process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY)),
      detail: process.env.WOMPI_INTEGRITY_SECRET ? 'Credenciales presentes' : 'Sin credenciales en el entorno',
    },
    {
      id: 'emails',
      label: 'Correos (Resend)',
      state: configured(Boolean(process.env.RESEND_API_KEY)),
      detail: process.env.RESEND_API_KEY ? 'Credenciales presentes' : 'Sin credenciales en el entorno',
    },
    {
      id: 'analytics',
      label: 'Analítica (GA4)',
      state: configured(Boolean(process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID)),
      detail: process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID ? 'Medición configurada' : 'Sin ID de medición',
    },
  ]
}

// ---- Saludo por hora de Bogotá ----

export function dashboardGreeting(nowIso: string): string {
  const { hours } = bogotaParts(nowIso)
  if (hours < 12) return 'Buenos días'
  if (hours < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

// ---- Orquestador ----

export async function getAdminDashboard(period: DashboardPeriod): Promise<DashboardData> {
  const range = resolveDashboardRange(period)
  const now = new Date(range.now)

  // Lista de campañas primero (es barata y "Requiere atención" la necesita
  // para detectar las que terminan pronto). getActiveCampaign va en paralelo.
  const [campaignsListR, activeCampaignR] = await Promise.allSettled([getCampaigns(), getActiveCampaign()])
  const campaignsList = campaignsListR.status === 'fulfilled' ? campaignsListR.value : []

  const [commercialR, activityR, attentionR, overviewR] = await Promise.allSettled([
    loadCommercial(range),
    loadActivity(),
    loadAttention(now, campaignsList),
    getDashboardStats(),
  ])

  const commercial = commercialR.status === 'fulfilled' ? commercialR.value : null
  const attention = attentionR
  const campaignR = activeCampaignR

  // Campaña activa: identidad de getActiveCampaign + números de la carga
  // comercial (misma ventana/período). 'normal' no cuenta como "campaña
  // activa" para esta tarjeta.
  let campaign: DashboardData['campaign']
  const activeCampaign =
    campaignR.status === 'fulfilled' && campaignR.value && campaignR.value.campaign_type !== 'normal'
      ? campaignR.value
      : null
  if (campaignR.status === 'rejected') {
    campaign = { ok: false }
  } else if (!activeCampaign) {
    campaign = { ok: true, summary: null }
  } else if (!commercial) {
    campaign = { ok: false }
  } else {
    campaign = {
      ok: true,
      summary: buildActiveCampaignSummary(
        activeCampaign,
        CAMPAIGN_TYPE_LABELS[activeCampaign.campaign_type],
        commercial.currentWindowOrders,
        commercial.previousWindowOrders,
        now
      ),
    }
  }

  let activityEvents: ActivityEvent[] | null =
    activityR.status === 'fulfilled' ? activityR.value : null
  // Añade los eventos de "cliente nuevo" (que solo la carga comercial sabe
  // detectar) y vuelve a fundir/ordenar.
  if (activityEvents && commercial && commercial.newCustomerEvents.length > 0) {
    activityEvents = buildActivityFeed(
      {
        newOrders: [],
        orderStatusChanges: [],
        newCustomers: commercial.newCustomerEvents,
        newReturns: [],
        newPqrsf: [],
      },
      10
    )
      .concat(activityEvents)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id.localeCompare(b.id)))
      .slice(0, 10)
  }

  return {
    period,
    range,
    greeting: dashboardGreeting(range.now),
    generatedAt: range.now,
    overview:
      overviewR.status === 'fulfilled' ? { ok: true, stats: overviewR.value } : { ok: false },
    commercial: commercial
      ? {
          ok: true,
          kpis: commercial.kpis,
          series: commercial.series,
          topProducts: commercial.topProducts,
          salesByType: commercial.salesByType,
          hasSales: commercial.hasSales,
        }
      : { ok: false },
    activity: activityEvents ? { ok: true, events: activityEvents } : { ok: false },
    attention:
      attention.status === 'fulfilled' ? { ok: true, alerts: attention.value } : { ok: false },
    campaign,
    storeStatus: buildStoreStatus(Boolean(commercial)),
  }
}
