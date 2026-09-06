import type { ProductType } from '@/types/database'
import type { DashboardOrderItem } from './dashboard_types'

// ============================================================
// Productos destacados + Ventas por tipo
// ============================================================
// Módulos PUROS que agregan las líneas de pedido (order_items) ya
// normalizadas de la ventana actual. NO tocan inventario ni CRUD — solo
// información comercial (unidades y facturación).

export type ProductRankSort = 'unidades' | 'facturacion'

export const PRODUCT_RANK_SORTS: ProductRankSort[] = ['unidades', 'facturacion']

export function isProductRankSort(value: unknown): value is ProductRankSort {
  return value === 'unidades' || value === 'facturacion'
}

export type TopProduct = {
  name: string
  productType: ProductType
  units: number
  revenue: number
}

// Top-N productos por unidades o por facturación. Agrupa por nombre
// congelado del producto (order_items.product_name) — es lo que se compró,
// aunque el producto se haya editado o borrado después.
export function buildTopProducts(
  items: DashboardOrderItem[],
  sort: ProductRankSort,
  limit = 5
): TopProduct[] {
  const byName = new Map<string, TopProduct>()

  for (const item of items) {
    const current =
      byName.get(item.productName) ??
      { name: item.productName, productType: item.productType, units: 0, revenue: 0 }
    current.units += item.quantity
    current.revenue += item.quantity * item.unitPrice
    byName.set(item.productName, current)
  }

  const rows = [...byName.values()]
  rows.sort((a, b) => {
    const primary = sort === 'unidades' ? b.units - a.units : b.revenue - a.revenue
    if (primary !== 0) return primary
    const secondary = sort === 'unidades' ? b.revenue - a.revenue : b.units - a.units
    if (secondary !== 0) return secondary
    return a.name.localeCompare(b.name)
  })

  return rows.slice(0, limit)
}

export type SalesByTypeRow = {
  type: ProductType
  label: string
  revenue: number
  units: number
  sharePct: number
}

export type SalesByType = {
  rows: SalesByTypeRow[]
  totalRevenue: number
  totalUnits: number
}

const TYPE_LABELS: Record<ProductType, string> = {
  tshirt: 'Camisetas',
  cap: 'Gorras',
  combo: 'Combos',
}

const TYPE_ORDER: ProductType[] = ['tshirt', 'cap', 'combo']

// Reparto de la facturación de la ventana entre camisetas, gorras y combos.
// Devuelve SIEMPRE las tres filas (0 si no hubo ventas de ese tipo),
// ordenadas por facturación descendente. `sharePct` nunca produce NaN: es 0
// cuando no hubo ninguna venta.
export function buildSalesByType(items: DashboardOrderItem[]): SalesByType {
  const revenueByType = new Map<ProductType, number>()
  const unitsByType = new Map<ProductType, number>()

  for (const item of items) {
    revenueByType.set(item.productType, (revenueByType.get(item.productType) ?? 0) + item.quantity * item.unitPrice)
    unitsByType.set(item.productType, (unitsByType.get(item.productType) ?? 0) + item.quantity)
  }

  const totalRevenue = [...revenueByType.values()].reduce((acc, n) => acc + n, 0)
  const totalUnits = [...unitsByType.values()].reduce((acc, n) => acc + n, 0)

  const rows: SalesByTypeRow[] = TYPE_ORDER.map((type) => {
    const revenue = revenueByType.get(type) ?? 0
    return {
      type,
      label: TYPE_LABELS[type],
      revenue,
      units: unitsByType.get(type) ?? 0,
      sharePct: totalRevenue === 0 ? 0 : (revenue / totalRevenue) * 100,
    }
  })

  rows.sort((a, b) => b.revenue - a.revenue || b.units - a.units || a.label.localeCompare(b.label))

  return { rows, totalRevenue, totalUnits }
}
