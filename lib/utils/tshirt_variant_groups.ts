import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { SIZE_ORDER } from '@/lib/constants/size_order'

export type ColorGroup<T> = {
  name: string
  hex: string
  sizes: Partial<Record<string, T>>
}

// Agrupa variantes por color — compartido por TshirtVariantsManager (CRUD
// individual, variantes ya persistidas con id/tshirt_id/available) y
// BulkVariantsPicker (Carga Masiva, variantes en borrador antes de existir
// en la base de datos: solo { color, size }). Genérico en T para servir a
// ambos sin duplicar el criterio de agrupamiento/orden en dos archivos.
export function buildColorGroups<T extends { color: string; size: string }>(variants: T[]): ColorGroup<T>[] {
  const byKey = new Map<string, ColorGroup<T>>()

  for (const variant of variants) {
    const key = variant.color.trim().toLowerCase()
    // formatColorName aquí para que colores ya guardados en minúscula (datos
    // previos a este formato) también se muestren en Title Case, sin migrar
    // la base de datos.
    const group = byKey.get(key) ?? { name: formatColorName(variant.color), hex: getColorValue(variant.color), sizes: {} }
    group.sizes[variant.size] = variant
    byKey.set(key, group)
  }

  // Colores "clásicos" primero y en su orden habitual; el resto (personalizados)
  // alfabético — solo afecta el orden de despliegue, no cuáles aparecen.
  const knownOrder = KNOWN_COLORS.map((c) => c.toLowerCase())
  return Array.from(byKey.entries())
    .sort(([a], [b]) => {
      const ia = knownOrder.indexOf(a)
      const ib = knownOrder.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
    .map(([, group]) => group)
}

// Mismo default que createTshirtAction inserta automáticamente para una
// camiseta creada por el CRUD individual (KNOWN_COLORS × SIZE_ORDER) —
// punto de partida al activar un picker de variantes en borrador (Carga
// Masiva, Edición Masiva) antes de que el admin lo ajuste. stock arranca
// vacío (el admin debe completarlo, nunca se le inventa un valor).
export function defaultKnownVariants(): { color: string; size: string; stock: string }[] {
  return KNOWN_COLORS.flatMap((color) => SIZE_ORDER.map((size) => ({ color, size, stock: '' })))
}
