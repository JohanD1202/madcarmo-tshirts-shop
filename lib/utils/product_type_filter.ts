import type { Category, ProductType, Tag } from '@/types/database'
import { getVisibleTags } from './category_tag_filter'

// Una colección/etiqueta ahora declara TODOS los tipos de producto a los
// que aplica en `product_types` (selección múltiple real — ver
// 20260831010000_category_tag_product_types_multi.sql, que elimina 'both':
// "camisetas y gorras" se guarda como dos valores en el array, no como un
// tercer valor especial). Usado para que el picker de colección/etiquetas
// de cada formulario (TshirtForm, CapForm, ComboForm, y sus equivalentes de
// carga/edición masiva) solo ofrezca las que realmente aplican al producto
// que se está creando/editando.
export function filterCategoriesByProductType(categories: Category[], productType: ProductType): Category[] {
  return categories.filter((category) => category.product_types.includes(productType))
}

export function filterTagsByProductType(tags: Tag[], productType: ProductType): Tag[] {
  return tags.filter((tag) => tag.product_types.includes(productType))
}

// Etiquetas visibles para un producto puntual: pertenecen a alguna de sus
// colecciones elegidas (getVisibleTags, agnóstico de tipo de producto) Y
// declaran ese product_type en su product_types — combina ambos filtros en
// un solo lugar porque CapForm/ComboForm/BulkCapCategoryModal/
// BulkCapGlobalConfigForm/BulkCapEditGlobalConfigForm repetían exactamente
// esta misma combinación por separado.
export function visibleTagsForProductType(
  tags: Tag[],
  tagCategoryIds: Record<string, string[]>,
  categoryIds: string[],
  productType: ProductType
): Tag[] {
  return getVisibleTags(tags, tagCategoryIds, categoryIds).filter((tag) => tag.product_types.includes(productType))
}
