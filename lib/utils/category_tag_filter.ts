import type { Tag } from '@/types/database'

// tag_id -> category_id[] (ver getAllCategoryTagIds) — acota qué etiquetas
// se pueden mostrar/elegir según las categorías seleccionadas. Compartido
// por TshirtForm (CRUD individual) y BulkGlobalConfigForm (Carga Masiva)
// para no duplicar el criterio en dos formularios.
//
// Sin categoría seleccionada: ninguna etiqueta (evita combinaciones sin
// sentido). Con una o más: solo las que pertenecen (vía category_tags) a
// alguna de las categorías seleccionadas — misma unión que ya usa
// CategoryFilterBar en la tienda.
export function getVisibleTags(tags: Tag[], tagCategoryIds: Record<string, string[]>, categoryIds: string[]): Tag[] {
  if (categoryIds.length === 0) return []
  return tags.filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => categoryIds.includes(categoryId)))
}

// Al cambiar las categorías, cualquier etiqueta ya elegida que deje de
// pertenecer al nuevo conjunto debe desmarcarse automáticamente.
export function pruneTagIdsForCategories(
  tags: Tag[],
  tagCategoryIds: Record<string, string[]>,
  newCategoryIds: string[],
  currentTagIds: string[]
): string[] {
  const stillValid = new Set(getVisibleTags(tags, tagCategoryIds, newCategoryIds).map((tag) => tag.id))
  return currentTagIds.filter((id) => stillValid.has(id))
}
