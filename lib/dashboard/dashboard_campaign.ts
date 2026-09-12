import { pctChange } from './dashboard_kpis'
import type { DashboardOrder } from './dashboard_types'
import type { Campaign } from '@/types/database'

// ============================================================
// Resumen de la campaña activa (tarjeta "Campaña activa")
// ============================================================
// Módulo PURO. NO administra campañas: solo resume la campaña que
// getActiveCampaign() ya devuelve, cruzándola con los pedidos-venta que el
// servicio ya trajo para los KPIs. Los días restantes y las ventas
// generadas se calculan aquí para poder testearlos sin base de datos.

export type ActiveCampaignSummary = {
  id: string
  name: string
  campaignTypeLabel: string
  /** null para la campaña 'normal' (sin fecha de fin). */
  daysRemaining: number | null
  endsAt: string | null
  revenue: number
  orders: number
  /** Variación de la facturación de la campaña vs. ventana anterior; null si no es calculable. */
  deltaPct: number | null
}

const DAY_MS = 24 * 60 * 60 * 1000

// Días naturales (redondeando hacia arriba) que faltan para ends_at. 0 si
// ya pasó; null si la campaña no tiene fecha de fin ('normal').
export function campaignDaysRemaining(campaign: Pick<Campaign, 'ends_at'>, now: Date = new Date()): number | null {
  if (!campaign.ends_at) return null
  const diff = new Date(campaign.ends_at).getTime() - now.getTime()
  if (diff <= 0) return 0
  return Math.ceil(diff / DAY_MS)
}

function revenueWithin(orders: DashboardOrder[], startsAt: string | null): { revenue: number; orders: number } {
  const from = startsAt ? new Date(startsAt).getTime() : -Infinity
  let revenue = 0
  let count = 0
  for (const order of orders) {
    if (order.status === 'cancelled') continue
    if (new Date(order.createdAt).getTime() < from) continue
    revenue += order.total
    count += 1
  }
  return { revenue, orders: count }
}

export function buildActiveCampaignSummary(
  campaign: Campaign,
  campaignTypeLabel: string,
  currentWindowOrders: DashboardOrder[],
  previousWindowOrders: DashboardOrder[],
  now: Date = new Date()
): ActiveCampaignSummary {
  const current = revenueWithin(currentWindowOrders, campaign.starts_at)
  const previous = revenueWithin(previousWindowOrders, campaign.starts_at)

  return {
    id: campaign.id,
    name: campaign.name,
    campaignTypeLabel,
    daysRemaining: campaignDaysRemaining(campaign, now),
    endsAt: campaign.ends_at,
    revenue: current.revenue,
    orders: current.orders,
    deltaPct: pctChange(current.revenue, previous.revenue),
  }
}
