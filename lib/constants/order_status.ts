import type { OrderStatus, OrderPaymentStatus } from '@/types/database'

// Valores reales del CHECK orders_status_check en Supabase (ver
// 20260823000000_order_status_flow_and_tracking.sql, que finalmente le da
// nombre explícito a ese constraint). Ya no existe 'pending': todo pedido
// nuevo nace 'confirmed' (create_checkout_order). 'packed' (Empacado) es un
// estado nuevo entre 'confirmed' y 'shipped'.
export const ORDER_STATUS_VALUES: OrderStatus[] = ['confirmed', 'packed', 'shipped', 'delivered', 'cancelled']

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  confirmed: 'Confirmado',
  packed: 'Empacado',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

export const ORDER_STATUS_BADGE_CLASSES: Record<OrderStatus, string> = {
  confirmed: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  packed: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  shipped: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  delivered: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  cancelled: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
}

// Única fuente de verdad de qué transición de estado es válida — reutilizada
// tanto por el select del admin (OrderStatusManager, para no ofrecer un
// estado inalcanzable) como por la validación de servidor
// (lib/orders/order_status_rules.ts / updateOrderStatusAction). Flujo:
// confirmed -> packed -> shipped -> delivered, con cancelled alcanzable
// desde confirmed/packed/shipped únicamente (nunca desde delivered/cancelled).
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
}

// Valores reales del CHECK payment_status_check en Supabase. No existen
// 'paid'/'failed': se muestran con esas etiquetas en español (ver
// PAYMENT_STATUS_LABELS) pero el valor real es 'approved'/'rejected'.
export const PAYMENT_STATUS_VALUES: OrderPaymentStatus[] = ['pending', 'approved', 'rejected', 'refunded']

export const PAYMENT_STATUS_LABELS: Record<OrderPaymentStatus, string> = {
  pending: 'Pendiente',
  approved: 'Pagado',
  rejected: 'Fallido',
  refunded: 'Reembolsado',
}

export const PAYMENT_STATUS_BADGE_CLASSES: Record<OrderPaymentStatus, string> = {
  pending: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400',
  approved: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  rejected: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  refunded: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
}

// 'pickup' no es seleccionable todavía en el checkout (ver
// DeliveryMethodStep) pero el esquema ya lo contempla — se mapea igual
// para que /rastrear-pedido no muestre el valor crudo de la base de datos
// si llega a existir.
export const DELIVERY_METHOD_LABELS: Record<'standard' | 'pickup', string> = {
  standard: 'Envío a domicilio',
  pickup: 'Recoger en tienda',
}
