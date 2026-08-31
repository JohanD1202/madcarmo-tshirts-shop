import { RETURN_WINDOW_BUSINESS_DAYS } from '@/lib/returns/return_constants'
import type { OrderStatus } from '@/types/database'

// Reglas de elegibilidad de una devolución, CENTRALIZADAS aquí (módulo puro,
// sin Supabase). La validación autoritativa vive en la RPC create_return /
// get_returnable_order_items (ver 20261009000000_returns_system.sql); estos
// helpers solo deciden qué mostrar/habilitar en la UI para no ofrecer una
// acción que el servidor va a rechazar.

// Cuenta los días hábiles (lun-vie) transcurridos DESPUÉS de `from` hasta
// hoy. El día de entrega es el día 0. Sin calendario de festivos — espejo
// de within_business_days() en Postgres.
export function businessDaysSince(from: Date, now: Date = new Date()): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (end <= start) return 0

  let counted = 0
  const cursor = new Date(start)
  cursor.setDate(cursor.getDate() + 1)
  while (cursor <= end) {
    const dow = cursor.getDay() // 0 dom ... 6 sáb
    if (dow !== 0 && dow !== 6) counted += 1
    cursor.setDate(cursor.getDate() + 1)
  }
  return counted
}

export function isWithinReturnWindow(deliveredAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!deliveredAt) return false
  const delivered = new Date(deliveredAt)
  if (Number.isNaN(delivered.getTime())) return false
  if (delivered > now) return true
  return businessDaysSince(delivered, now) <= RETURN_WINDOW_BUSINESS_DAYS
}

// Un pedido admite iniciar una solicitud de devolución si está entregado y
// dentro de la ventana. (Que además QUEDEN unidades no-Bajo-Pedido por
// devolver lo resuelve get_returnable_order_items.)
export function isOrderReturnEligible(
  status: OrderStatus,
  deliveredAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  return status === 'delivered' && isWithinReturnWindow(deliveredAt, now)
}

// Cantidad de una línea que todavía puede devolverse.
export function returnableQuantity(purchased: number, alreadyReturned: number): number {
  return Math.max(0, purchased - alreadyReturned)
}
