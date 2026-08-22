// Elige qué color se agrega por defecto al usar el hover "Agregar al
// Carrito" de una tarjeta de producto — reemplaza el criterio fijo anterior
// (siempre 'negro', ver CARD_DEFAULT_COLOR en tshirts_repository_impl.ts).
// Reglas, en orden de prioridad:
//   1. Si existe Negro entre los colores disponibles, se usa Negro.
//   2. Si el producto tiene un único color (y no es Negro), se usa ese.
//   3. Si hay varios colores sin Negro: Blanco, si no Crema, si no
//      cualquiera de los restantes al azar.
//   4. Sin colores válidos: null (el llamador debe manejarlo sin romper la
//      tarjeta — ver selectCardVariants, que devuelve un arreglo vacío).
// Puramente estructural — nunca filtra por stock/disponibilidad, eso lo
// sigue resolviendo exactamente la misma lógica de siempre en
// ProductCard.tsx (isVariantPurchasable, pickDefaultSize, el guard de
// canPurchase) sobre las variantes que esta función deja pasar.
export function pickCardDefaultColor(colors: string[]): string | null {
  const distinct = Array.from(new Set(colors.map((c) => c.trim().toLowerCase()))).filter(Boolean)
  if (distinct.length === 0) return null

  if (distinct.includes('negro')) return 'negro'
  if (distinct.length === 1) return distinct[0]
  if (distinct.includes('blanco')) return 'blanco'
  if (distinct.includes('crema')) return 'crema'

  return distinct[Math.floor(Math.random() * distinct.length)]
}
