import type { OrderStatus, ProductType } from '@/types/database'

// ============================================================
// Formas normalizadas que consumen los helpers PUROS del Dashboard
// ============================================================
// El servicio (admin_dashboard_service.ts) traduce las filas crudas de
// Supabase a estas formas; todos los cálculos (KPIs, serie, top de
// productos, ventas por tipo, actividad, alertas) trabajan solo con esto,
// nunca con el cliente de Supabase — así se testean sin base de datos.

export type DashboardOrder = {
  id: string
  /** ISO (orders.created_at). */
  createdAt: string
  /** orders.total en COP. */
  total: number
  status: OrderStatus
  /**
   * Identidad del comprador para "clientes nuevos": documento si existe,
   * si no el correo en minúsculas, si no un valor único derivado del id
   * del pedido (un pedido sin ninguno de los dos cuenta como comprador
   * propio, nunca se fusiona con otro).
   */
  customerKey: string
}

export type DashboardOrderItem = {
  orderId: string
  productType: ProductType
  productName: string
  quantity: number
  /** order_items.unit_price en COP. */
  unitPrice: number
}

// Documento/correo -> customerKey, con la misma normalización en todos
// lados. Exportada para que el servicio y los tests generen la clave igual.
export function toCustomerKey(input: {
  id: string
  document?: string | null
  email?: string | null
}): string {
  const doc = input.document?.trim()
  if (doc) return `doc:${doc.toLowerCase()}`
  const email = input.email?.trim().toLowerCase()
  if (email) return `email:${email}`
  return `order:${input.id}`
}
