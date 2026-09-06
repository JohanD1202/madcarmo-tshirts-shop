import { bogotaParts } from '@/lib/utils/bogota_time'
import type { DashboardRange } from './dashboard_period'
import type { DashboardOrder } from './dashboard_types'

// ============================================================
// Serie de ventas del período (para la gráfica principal)
// ============================================================
// Módulo PURO. Reparte los pedidos-venta de la ventana actual en cubos de
// tamaño fijo (una hora para "Hoy", un día para el resto) desde
// currentStart hasta ahora. Devuelve SIEMPRE todos los cubos, incluidos los
// que quedaron en 0 — la gráfica necesita el eje completo.

export type SalesPoint = {
  /** ISO del inicio del cubo. */
  startsAt: string
  /** Etiqueta corta para el eje X ("14:00" para horas, "04/09" para días), hora de Bogotá. */
  label: string
  revenue: number
  orders: number
}

const MAX_BUCKETS = 120

export function buildSalesSeries(orders: DashboardOrder[], range: DashboardRange): SalesPoint[] {
  const startMs = new Date(range.currentStart).getTime()
  const endMs = new Date(range.now).getTime()
  const { bucketMs, bucket } = range

  const rawCount = Math.max(1, Math.ceil((endMs - startMs) / bucketMs))
  const bucketCount = Math.min(rawCount, MAX_BUCKETS)

  const points: SalesPoint[] = Array.from({ length: bucketCount }, (_, i) => {
    const bucketStartMs = startMs + i * bucketMs
    return {
      startsAt: new Date(bucketStartMs).toISOString(),
      label: bucketLabel(bucketStartMs, bucket),
      revenue: 0,
      orders: 0,
    }
  })

  for (const order of orders) {
    if (order.status === 'cancelled') continue
    const t = new Date(order.createdAt).getTime()
    if (t < startMs || t >= endMs) continue
    const index = Math.min(bucketCount - 1, Math.floor((t - startMs) / bucketMs))
    if (index < 0) continue
    points[index].revenue += order.total
    points[index].orders += 1
  }

  return points
}

function bucketLabel(ms: number, bucket: 'hour' | 'day'): string {
  const { month, day, hours } = bogotaParts(new Date(ms).toISOString())
  if (bucket === 'hour') return `${String(hours).padStart(2, '0')}:00`
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
}
