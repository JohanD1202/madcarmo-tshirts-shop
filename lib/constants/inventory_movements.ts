import type {
  InventoryMovementType,
  AdminStockAvailabilityFilter,
  AdminStockProductTypeFilter,
} from '@/types/database'

// Valores reales del CHECK inventory_movements_movement_type_check (ver
// 20260906000000_stock_reservations_schema.sql). Mismo patrón que
// ORDER_STATUS_VALUES/ORDER_STATUS_LABELS en order_status.ts.
export const INVENTORY_MOVEMENT_TYPE_VALUES: InventoryMovementType[] = ['sale', 'restock', 'return', 'adjustment']

export const INVENTORY_MOVEMENT_TYPE_LABELS: Record<InventoryMovementType, string> = {
  sale: 'Venta',
  restock: 'Entrada',
  adjustment: 'Ajuste',
  return: 'Devolución',
}

export const INVENTORY_MOVEMENT_TYPE_BADGE_CLASSES: Record<InventoryMovementType, string> = {
  sale: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  restock: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  adjustment: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400',
  return: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
}

// Filtro de disponibilidad de Admin -> Stock (ver AdminStockAvailabilityFilter).
// 'low_stock' (Fase 3) agregado entre 'available' y 'out_of_stock' — sigue
// el mismo orden en que aparece en el listado real (disponible normal ->
// disponible bajo -> agotado -> sin gestionar).
export const ADMIN_STOCK_AVAILABILITY_VALUES: AdminStockAvailabilityFilter[] = [
  'all',
  'available',
  'low_stock',
  'out_of_stock',
  'not_managed',
]

export const ADMIN_STOCK_AVAILABILITY_LABELS: Record<AdminStockAvailabilityFilter, string> = {
  all: 'Todos',
  available: 'Disponibles',
  low_stock: 'Últimas unidades',
  out_of_stock: 'Agotados',
  not_managed: 'No gestionados',
}

// Filtro de tipo de producto de Admin -> Stock (ver
// AdminStockProductTypeFilter) — independiente del filtro de
// disponibilidad, se combinan con AND en getAdminStockProductsPage. 'combo'
// se agregó junto con el resto de la tarea "Stock por producto": Admin ->
// Stock ahora también lista Combos (informativos, sin inventario propio).
export const ADMIN_STOCK_PRODUCT_TYPE_VALUES: AdminStockProductTypeFilter[] = ['all', 'tshirt', 'cap', 'combo']

export const ADMIN_STOCK_PRODUCT_TYPE_LABELS: Record<AdminStockProductTypeFilter, string> = {
  all: 'Todos',
  tshirt: 'Camisetas',
  cap: 'Gorras',
  combo: 'Combos',
}
