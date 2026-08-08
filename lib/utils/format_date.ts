import { bogotaParts } from './bogota_time'

const MONTH_ABBREVIATIONS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

// "04 Ago 2026" — formato de fecha usado en /admin/pedidos (listado y
// detalle). Se arma a mano en vez de toLocaleDateString('es-CO', { month:
// 'short' }) porque ese formato varía entre entornos/versiones de ICU (a
// veces "ago.", a veces "ago"), y este panel necesita un formato estable.
// Usa bogotaParts (hora de Bogotá, no la del navegador/servidor) para que
// la fecha mostrada sea consistente sin importar dónde se renderice esta
// página — ver lib/utils/bogota_time.ts.
export function formatOrderDate(isoDate: string): string {
  const { year, month, day } = bogotaParts(isoDate)
  return `${String(day).padStart(2, '0')} ${MONTH_ABBREVIATIONS[month - 1]} ${year}`
}

// "14:35" — hora de Bogotá (America/Bogota), acompaña a formatOrderDate en
// una segunda línea (ver OrdersTable).
export function formatOrderTime(isoDate: string): string {
  const { hours, minutes } = bogotaParts(isoDate)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
