export type BulkVisibilityAction = 'hide' | 'show' | null

// Decide qué botón mostrar (o ninguno) en la barra de selección múltiple del
// Dashboard de Camisetas (ver BulkTshirtActionsBar): "Volverlas Invisibles"
// si TODAS las seleccionadas están activas, "Volverlas Visibles" si TODAS
// están inactivas, y ningún botón si hay una mezcla — recalculado en cada
// cambio de selección (agregar/quitar una camiseta), nunca memoizado.
export function resolveBulkVisibilityAction(items: { is_visible: boolean }[]): BulkVisibilityAction {
  if (items.length === 0) return null
  if (items.every((item) => item.is_visible)) return 'hide'
  if (items.every((item) => !item.is_visible)) return 'show'
  return null
}
