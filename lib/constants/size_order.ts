export const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'XXL'] as const

export function compareSizes(a: string, b: string): number {
  const indexA = SIZE_ORDER.indexOf(a as (typeof SIZE_ORDER)[number])
  const indexB = SIZE_ORDER.indexOf(b as (typeof SIZE_ORDER)[number])

  if (indexA === -1 && indexB === -1) return 0
  if (indexA === -1) return 1
  if (indexB === -1) return -1
  return indexA - indexB
}
