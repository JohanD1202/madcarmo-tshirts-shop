import type { AdminVariantStockRow } from '@/types/database'

export type AggregatedVariantStock = {
  on_hand: number | null
  reserved: number | null
  available: number | null
  is_managed: boolean
  is_out_of_stock: boolean
  is_low_stock: boolean
}

// Agrega el inventario de TODAS las variantes de un mismo producto (una
// fila de admin_variant_stock por variante, ver stock_service.ts) a un
// único total — usado tanto por Admin -> Stock (una fila por producto, ver
// getAdminStockProductsPage) como por el modal "Actualizar Stock" (resumen
// "Físico/Reservado/Disponible" debajo de las variantes). Extraído a este
// módulo puro (sin `createClient`) para que pueda importarse tanto desde el
// servidor (stock_service.ts) como desde el modal cliente, que recalcula el
// mismo resumen a partir de las filas ya cargadas — una sola fórmula, nunca
// dos.
//
// Solo cuentan las variantes GESTIONADAS (is_managed=true, con fila real en
// tshirt_variant_stock/cap_variant_stock) — mismo criterio "no gestionada =
// se ignora, nunca se inventa un 0" que ya usa el resto del sistema de
// stock. Si ninguna variante está gestionada, el total es is_managed=false
// con on_hand/reserved/available en null (nunca 0), igual que una variante
// individual sin gestionar en AdminVariantStockRow.
export function aggregateVariantStock(rows: AdminVariantStockRow[], lowStockThreshold: number): AggregatedVariantStock {
  const managedRows = rows.filter((row) => row.is_managed)

  if (managedRows.length === 0) {
    return { on_hand: null, reserved: null, available: null, is_managed: false, is_out_of_stock: false, is_low_stock: false }
  }

  const on_hand = managedRows.reduce((sum, row) => sum + (row.on_hand ?? 0), 0)
  const reserved = managedRows.reduce((sum, row) => sum + (row.reserved ?? 0), 0)
  const available = on_hand - reserved

  return {
    on_hand,
    reserved,
    available,
    is_managed: true,
    is_out_of_stock: available <= 0,
    is_low_stock: available > 0 && available < lowStockThreshold,
  }
}
