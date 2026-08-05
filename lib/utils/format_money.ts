// "$145.000" — usado en /admin/pedidos (listado, detalle y el diálogo de
// confirmación de cambio de estado). Único lugar que formatea moneda para
// esta sección, para no repetir `${value.toLocaleString('es-CO')}` en cada
// componente que lo necesita.
export function formatMoney(value: number): string {
  return `$${value.toLocaleString('es-CO')}`
}
