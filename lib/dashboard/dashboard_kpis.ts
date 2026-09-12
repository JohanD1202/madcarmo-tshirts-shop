import type { DashboardOrder, DashboardOrderItem } from './dashboard_types'

// ============================================================
// KPIs del Dashboard + comparación con el período anterior
// ============================================================
// Módulo PURO. "Venta" = pedido con status !== 'cancelled' (los pedidos
// nacen 'confirmed' desde el checkout; 'cancelled' es el único estado que
// no cuenta como ingreso). El servicio ya filtra los cancelados antes de
// llegar aquí, pero computeKpis vuelve a excluirlos por robustez.

export type Kpi = {
  value: number
  previous: number
  /**
   * Variación porcentual vs. período anterior. `null` cuando no es
   * calculable sin producir NaN/Infinity: período anterior en 0. El
   * componente muestra "Nuevo" (si hay valor actual) o nada (si ambos
   * son 0) en ese caso — nunca "NaN"/"Infinity".
   */
  deltaPct: number | null
}

export type DashboardKpis = {
  revenue: Kpi
  orders: Kpi
  averageTicket: Kpi
  newCustomers: Kpi
  unitsSold: Kpi
}

// Variación porcentual segura frente a divisor 0.
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return ((current - previous) / previous) * 100
}

function kpi(current: number, previous: number): Kpi {
  return { value: current, previous, deltaPct: pctChange(current, previous) }
}

function sum(values: number[]): number {
  return values.reduce((acc, n) => acc + n, 0)
}

function isSale(order: DashboardOrder): boolean {
  return order.status !== 'cancelled'
}

// Claves de comprador cuyo PRIMER pedido de todos cae dentro de [from, to).
// `orders` debe venir ordenado ascendente por createdAt e incluir TODOS los
// pedidos de ambas ventanas (actual + anterior). `priorKeys` = compradores
// que ya habían comprado antes del inicio de la ventana anterior. Un
// comprador cuyo primer pedido está en la ventana anterior cuenta para esa
// ventana, nunca para la actual.
export function firstTimeCustomerKeys(
  ordersAsc: DashboardOrder[],
  priorKeys: Set<string>,
  from: string,
  to: string
): Set<string> {
  const seen = new Set<string>()
  const result = new Set<string>()

  for (const order of ordersAsc) {
    if (!isSale(order)) continue
    const key = order.customerKey
    const isFirstEver = !priorKeys.has(key) && !seen.has(key)
    seen.add(key)
    if (isFirstEver && order.createdAt >= from && order.createdAt < to) {
      result.add(key)
    }
  }

  return result
}

export type ComputeKpisInput = {
  currentOrders: DashboardOrder[]
  previousOrders: DashboardOrder[]
  currentItems: DashboardOrderItem[]
  previousItems: DashboardOrderItem[]
  currentNewCustomers: number
  previousNewCustomers: number
}

export function computeKpis(input: ComputeKpisInput): DashboardKpis {
  const currentSales = input.currentOrders.filter(isSale)
  const previousSales = input.previousOrders.filter(isSale)

  const currentRevenue = sum(currentSales.map((o) => o.total))
  const previousRevenue = sum(previousSales.map((o) => o.total))

  const currentCount = currentSales.length
  const previousCount = previousSales.length

  const currentTicket = currentCount === 0 ? 0 : currentRevenue / currentCount
  const previousTicket = previousCount === 0 ? 0 : previousRevenue / previousCount

  const currentUnits = sum(input.currentItems.map((it) => it.quantity))
  const previousUnits = sum(input.previousItems.map((it) => it.quantity))

  return {
    revenue: kpi(currentRevenue, previousRevenue),
    orders: kpi(currentCount, previousCount),
    averageTicket: kpi(Math.round(currentTicket), Math.round(previousTicket)),
    newCustomers: kpi(input.currentNewCustomers, input.previousNewCustomers),
    unitsSold: kpi(currentUnits, previousUnits),
  }
}
