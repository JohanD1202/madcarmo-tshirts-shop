import type { Category, ProductType, Tag } from '@/types/database'

// Una colección/etiqueta con product_type 'tshirt'/'cap' solo aplica a ese
// tipo de producto; 'both' aplica a los dos. Usado para que el picker de
// colección/etiquetas de cada formulario (TshirtForm, CapForm, y sus
// equivalentes de carga/edición masiva) solo ofrezca las que realmente
// aplican al producto que se está creando/editando — sin este filtro, una
// colección marcada "Gorras" seguiría apareciendo seleccionable al crear
// una camiseta, y viceversa.
export function filterCategoriesByProductType(categories: Category[], productType: ProductType): Category[] {
  return categories.filter((category) => category.product_type === productType || category.product_type === 'both')
}

export function filterTagsByProductType(tags: Tag[], productType: ProductType): Tag[] {
  return tags.filter((tag) => tag.product_type === productType || tag.product_type === 'both')
}
