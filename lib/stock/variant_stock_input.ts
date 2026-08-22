// Validación compartida del campo "Inventario" de una variante (camiseta o
// gorra) en TODOS los formularios de creación/edición/carga masiva — nunca
// se reimplementa este regex/parseo en más de un lugar (ver plan de
// inventario por variante). Se usa tanto en cliente (feedback inmediato en
// los formularios) como en las server actions (defensa en profundidad),
// además del respaldo final que ya existe en Postgres: `p_new_on_hand INT`
// (rechaza decimales) + `CHECK (on_hand >= 0)` en admin_set_tshirt_variant_stock
// / admin_set_cap_variant_stock (ver lib/services/stock_service.ts).
export const INVALID_STOCK_ERROR = 'Ingresa un inventario válido (número entero, 0 o mayor).'

// Solo dígitos (sin signo, sin punto/coma decimal, sin espacios) — acepta
// exactamente "0", "1", "2", "10", "100"...; rechaza vacío, "-1", "1.5",
// "abc", y cualquier otro texto. `raw` ya viene recortado por el llamador
// si corresponde (no se hace trim acá para no ocultar un valor con espacios
// intercalados, ej. "1 0").
const STOCK_PATTERN = /^\d+$/

export function parseVariantStockInput(raw: string): number | null {
  if (!STOCK_PATTERN.test(raw)) return null
  const value = Number(raw)
  return Number.isInteger(value) && value >= 0 ? value : null
}
