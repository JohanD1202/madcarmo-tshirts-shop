import { ORDER_STATUS_LABELS } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'

// ============================================================
// Actividad reciente del Dashboard
// ============================================================
// Módulo PURO. Recibe eventos ya extraídos de datos REALES (pedidos,
// cambios de estado de pedido, primeras compras, devoluciones, PQRSF) y los
// funde en una única lista cronológica. No inventa actividad: si una fuente
// viene vacía, simplemente no aporta eventos.

export type ActivityKind =
  | 'order_new'
  | 'order_status'
  | 'customer_new'
  | 'return_new'
  | 'pqrsf_new'

export type ActivityEvent = {
  id: string
  kind: ActivityKind
  /** ISO. */
  at: string
  text: string
  /** Ruta real del panel a la que lleva el evento. */
  href: string
}

export type ActivityFeedInput = {
  newOrders: { reference: string; at: string }[]
  orderStatusChanges: { reference: string; status: OrderStatus; at: string }[]
  newCustomers: { label: string; at: string }[]
  newReturns: { number: string; at: string }[]
  newPqrsf: { radicado: string; at: string }[]
}

// Estados de pedido que valen como "actividad" (los que el negocio
// comunica). 'confirmed' no entra: es el estado con el que nace el pedido y
// ya está cubierto por el evento "nuevo pedido".
const ACTIVITY_ORDER_STATUSES: OrderStatus[] = ['packed', 'shipped', 'delivered', 'cancelled']

const ORDER_STATUS_ACTIVITY_TEXT: Record<OrderStatus, string> = {
  confirmed: 'confirmado',
  packed: 'empacado',
  shipped: 'enviado',
  delivered: 'entregado',
  cancelled: 'cancelado',
}

export function buildActivityFeed(input: ActivityFeedInput, limit = 10): ActivityEvent[] {
  const events: ActivityEvent[] = []

  for (const order of input.newOrders) {
    events.push({
      id: `order_new:${order.reference}`,
      kind: 'order_new',
      at: order.at,
      text: `Nuevo pedido ${order.reference}`,
      href: '/admin/pedidos',
    })
  }

  for (const change of input.orderStatusChanges) {
    if (!ACTIVITY_ORDER_STATUSES.includes(change.status)) continue
    events.push({
      id: `order_status:${change.reference}:${change.status}:${change.at}`,
      kind: 'order_status',
      at: change.at,
      text: `Pedido ${change.reference} ${ORDER_STATUS_ACTIVITY_TEXT[change.status]}`,
      href: '/admin/pedidos',
    })
  }

  for (const customer of input.newCustomers) {
    events.push({
      id: `customer_new:${customer.label}:${customer.at}`,
      kind: 'customer_new',
      at: customer.at,
      text: customer.label ? `Nuevo cliente: ${customer.label}` : 'Nuevo cliente',
      href: '/admin/clientes',
    })
  }

  for (const ret of input.newReturns) {
    events.push({
      id: `return_new:${ret.number}`,
      kind: 'return_new',
      at: ret.at,
      text: `Nueva devolución ${ret.number}`,
      href: '/admin/devoluciones',
    })
  }

  for (const pqrsf of input.newPqrsf) {
    events.push({
      id: `pqrsf_new:${pqrsf.radicado}`,
      kind: 'pqrsf_new',
      at: pqrsf.at,
      text: `Nueva PQRSF ${pqrsf.radicado}`,
      href: '/admin/pqrsf',
    })
  }

  // Dedup defensivo por id + orden cronológico descendente estable.
  const byId = new Map<string, ActivityEvent>()
  for (const event of events) {
    if (!byId.has(event.id)) byId.set(event.id, event)
  }

  return [...byId.values()]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id.localeCompare(b.id)))
    .slice(0, limit)
}

// Re-export para que el componente muestre el nombre "bonito" del estado si
// lo necesita, sin volver a importar order_status.
export { ORDER_STATUS_LABELS }
