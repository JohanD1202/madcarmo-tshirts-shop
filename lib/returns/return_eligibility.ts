import { RETURN_WINDOW_BUSINESS_DAYS } from '@/lib/returns/return_constants'
import { anyReturnWindowOpen } from '@/lib/returns/return_policy'
import { businessDaysElapsed } from '@/lib/utils/business_days'
import type { OrderStatus } from '@/types/database'

// Reglas de elegibilidad de una devolución, CENTRALIZADAS aquí (módulo puro,
// sin Supabase). La validación autoritativa vive en la RPC create_return /
// get_returnable_order_items (ver 20261009000000_returns_system.sql); estos
// helpers solo deciden qué mostrar/habilitar en la UI para no ofrecer una
// acción que el servidor va a rechazar.

// La ventana se cuenta SIEMPRE desde orders.delivered_at (el instante exacto
// en que el pedido pasó a 'delivered', sellado por el trigger
// orders_stamp_lifecycle_dates — ver 20261009000001). Nunca desde created_at
// ni ninguna otra fecha. El día de la entrega es el día 0; a partir de ahí
// se cuentan días hábiles (lun-vie, hora de Bogotá) reutilizando
// businessDaysElapsed — la MISMA fórmula que usa el resto del proyecto
// (PQRSF) y espejo de within_business_days() en Postgres. Sábados y domingos
// no descuentan.
export function isWithinReturnWindow(
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  if (!deliveredAt) return false
  if (Number.isNaN(new Date(deliveredAt).getTime())) return false
  // businessDaysElapsed devuelve 0 si `nowISO` no supera el día de entrega
  // (incluida una entrega registrada "en el futuro"): recién entregado =>
  // 0 días hábiles => dentro de la ventana, con los 5 días completos.
  return businessDaysElapsed(deliveredAt, nowISO) <= RETURN_WINDOW_BUSINESS_DAYS
}

// Un pedido admite iniciar una solicitud de devolución si está entregado y
// TODAVÍA hay alguna ventana abierta: retracto (5 días hábiles) o garantía
// (90 días calendario). La ventana concreta se valida por MOTIVO en el
// asistente y, de forma autoritativa, en la RPC create_return. (Que además
// QUEDEN unidades no-Bajo-Pedido por devolver lo resuelve
// get_returnable_order_items.)
export function isOrderReturnEligible(
  status: OrderStatus,
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  return status === 'delivered' && anyReturnWindowOpen(deliveredAt, nowISO)
}

// Cantidad de una línea que todavía puede devolverse.
export function returnableQuantity(purchased: number, alreadyReturned: number): number {
  return Math.max(0, purchased - alreadyReturned)
}
