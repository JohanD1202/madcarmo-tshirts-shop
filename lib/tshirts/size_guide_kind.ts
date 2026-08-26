// Determina qué guía de tallas debe verse en el detalle de un producto a
// partir de sus géneros asignados (product.genders, ver types/database.ts).
// Prioridad: 'unisex' gana siempre que esté presente (spec: al abrir la
// guía en un producto Unisex se muestra inicialmente Hombre con un selector
// para cambiar a Mujer, nunca un tercer modal separado); si no hay
// 'unisex', se usa 'hombre' o 'mujer' según cuál esté asignado. Cualquier
// otro caso (solo 'niños', o sin género reconocido) devuelve null: la guía
// de niños/niñas ya está preparada en lib/constants/size_guide_data.ts pero
// el enlace "Guía de Tallas" no debe mostrarse todavía para esos productos.
export type SizeGuideDisplayKind = 'hombre' | 'mujer' | 'unisex'

export function getSizeGuideDisplayKind(genderSlugs: string[]): SizeGuideDisplayKind | null {
  if (genderSlugs.includes('unisex')) return 'unisex'
  if (genderSlugs.includes('hombre')) return 'hombre'
  if (genderSlugs.includes('mujer')) return 'mujer'
  return null
}
