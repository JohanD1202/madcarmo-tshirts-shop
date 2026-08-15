export const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const

export function compareSizes(a: string, b: string): number {
  const indexA = SIZE_ORDER.indexOf(a as (typeof SIZE_ORDER)[number])
  const indexB = SIZE_ORDER.indexOf(b as (typeof SIZE_ORDER)[number])

  if (indexA === -1 && indexB === -1) return 0
  if (indexA === -1) return 1
  if (indexB === -1) return -1
  return indexA - indexB
}

// Talla preseleccionada por defecto en la tarjeta de producto (ver
// ProductCard.tsx) — siempre la primera de SIZE_ORDER, para no tener que
// mantener el valor 'XS' sincronizado a mano en dos lugares si el primer
// elemento de SIZE_ORDER llegara a cambiar en el futuro.
export const DEFAULT_SIZE: (typeof SIZE_ORDER)[number] = SIZE_ORDER[0]

// Elige la talla preseleccionada entre las variantes de un producto: la
// DEFAULT_SIZE si está disponible, o si no la primera talla disponible en
// el orden de SIZE_ORDER — nunca una talla no disponible, y nunca `null`
// salvo que NINGUNA variante esté disponible. Genérico sobre cualquier
// forma de variante que tenga `size`/`available` (sirve tanto para
// TshirtVariant como para cualquier otro shape futuro con esas dos
// columnas), y no asume que `variants` ya venga ordenado.
export function pickDefaultSize<T extends { size: string; available: boolean }>(variants: T[]): string | null {
  const available = variants.filter((v) => v.available).sort((a, b) => compareSizes(a.size, b.size))
  return available.find((v) => v.size === DEFAULT_SIZE)?.size ?? available[0]?.size ?? null
}
