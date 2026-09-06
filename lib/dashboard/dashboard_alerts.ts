import { getCampaignStatus } from '@/lib/utils/campaign_status'
import type { Campaign } from '@/types/database'

// ============================================================
// "Requiere atención" — reglas de alertas del Dashboard
// ============================================================
// Módulo PURO. Recibe CONTEOS ya calculados por el servicio (que a su vez
// los saca de los servicios existentes de pedidos / stock / PQRSF /
// devoluciones / campañas — nunca reglas nuevas de negocio) y arma la lista
// de alertas. Una alerta solo aparece si su conteo es > 0; si ninguna
// aparece, la sección se muestra en positivo ("Todo está en orden").

export type AlertSeverity = 'critical' | 'warning' | 'info'

export type DashboardAlert = {
  id: string
  severity: AlertSeverity
  label: string
  href: string
  count: number
}

export type AlertsInput = {
  /** Pedidos en estado 'confirmed' (por preparar). */
  ordersToPrepare: number
  /** Pedidos en estado 'packed' (por enviar). */
  ordersToShip: number
  /** Productos con is_low_stock (Admin → Stock). */
  lowStock: number
  /** Productos con is_out_of_stock (Admin → Stock). */
  outOfStock: number
  /** PQRSF en estado 'recibida' o 'en_revision' (aún sin responder). */
  pqrsfUnanswered: number
  /** Devoluciones cuya pelota está en el lado del admin. */
  returnsPending: number
  /** Campañas activas que terminan dentro de la ventana de aviso. */
  campaignsEndingSoon: number
}

const SEVERITY_RANK: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 }

// "1 pedido" / "3 pedidos".
function plural(count: number, singular: string, plural: string): string {
  return count === 1 ? `${count} ${singular}` : `${count} ${plural}`
}

export function buildAlerts(input: AlertsInput): DashboardAlert[] {
  const candidates: DashboardAlert[] = [
    {
      id: 'orders-to-prepare',
      severity: 'critical',
      count: input.ordersToPrepare,
      label: `${plural(input.ordersToPrepare, 'pedido', 'pedidos')} por preparar`,
      href: '/admin/pedidos?status=confirmed',
    },
    {
      id: 'orders-to-ship',
      severity: 'critical',
      count: input.ordersToShip,
      label: `${plural(input.ordersToShip, 'pedido', 'pedidos')} por enviar`,
      href: '/admin/pedidos?status=packed',
    },
    {
      id: 'out-of-stock',
      severity: 'warning',
      count: input.outOfStock,
      label: `${plural(input.outOfStock, 'producto agotado', 'productos agotados')}`,
      href: '/admin/stock?availability=out_of_stock',
    },
    {
      id: 'low-stock',
      severity: 'warning',
      count: input.lowStock,
      label: `${plural(input.lowStock, 'producto', 'productos')} con stock bajo`,
      href: '/admin/stock?availability=low_stock',
    },
    {
      id: 'pqrsf-unanswered',
      severity: 'warning',
      count: input.pqrsfUnanswered,
      label: `${plural(input.pqrsfUnanswered, 'PQRSF sin responder', 'PQRSF sin responder')}`,
      href: '/admin/pqrsf',
    },
    {
      id: 'returns-pending',
      severity: 'info',
      count: input.returnsPending,
      label: `${plural(input.returnsPending, 'devolución pendiente', 'devoluciones pendientes')}`,
      href: '/admin/devoluciones',
    },
    {
      id: 'campaigns-ending',
      severity: 'info',
      count: input.campaignsEndingSoon,
      label:
        input.campaignsEndingSoon === 1
          ? '1 campaña termina pronto'
          : `${input.campaignsEndingSoon} campañas terminan pronto`,
      href: '/admin/campanas',
    },
  ]

  return candidates
    .filter((alert) => alert.count > 0)
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.count - a.count)
}

export const CAMPAIGN_ENDING_SOON_DAYS = 3

// Campañas con fecha que están activas ahora y terminan dentro de
// `withinDays`. Reutiliza getCampaignStatus (misma derivación que
// /admin/campanas) — no introduce estados nuevos. 'normal' nunca cuenta
// (no tiene ends_at).
export function campaignsEndingSoon(
  campaigns: Campaign[],
  now: Date = new Date(),
  withinDays = CAMPAIGN_ENDING_SOON_DAYS
): Campaign[] {
  const horizonMs = now.getTime() + withinDays * 24 * 60 * 60 * 1000

  return campaigns.filter((campaign) => {
    if (campaign.campaign_type === 'normal' || !campaign.ends_at) return false
    if (getCampaignStatus(campaign, now) !== 'active') return false
    const endsMs = new Date(campaign.ends_at).getTime()
    return endsMs >= now.getTime() && endsMs <= horizonMs
  })
}
