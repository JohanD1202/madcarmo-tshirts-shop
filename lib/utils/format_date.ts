const MONTH_ABBREVIATIONS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

// "04 Ago 2026" — formato de fecha usado en /admin/pedidos (listado y
// detalle). Se arma a mano en vez de toLocaleDateString('es-CO', { month:
// 'short' }) porque ese formato varía entre entornos/versiones de ICU (a
// veces "ago.", a veces "ago"), y este panel necesita un formato estable.
export function formatOrderDate(isoDate: string): string {
  const date = new Date(isoDate)
  const day = String(date.getDate()).padStart(2, '0')
  const month = MONTH_ABBREVIATIONS[date.getMonth()]
  return `${day} ${month} ${date.getFullYear()}`
}

// "14:35" — hora local del navegador/servidor, acompaña a formatOrderDate en
// una segunda línea (ver OrdersTable).
export function formatOrderTime(isoDate: string): string {
  const date = new Date(isoDate)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}
