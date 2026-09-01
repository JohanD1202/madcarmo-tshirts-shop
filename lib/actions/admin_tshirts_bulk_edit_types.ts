// Tipos e input compartidos entre BulkEditForm (cliente) y
// bulkUpdateTshirtsAction (servidor). En un archivo aparte y SIN 'use
// server' por la misma razón que admin_tshirts_bulk_types.ts (Carga
// Masiva): un módulo con esa directiva solo puede exportar funciones async.

// stock viaja como string crudo (mismo criterio que BulkVariantInput de
// Carga Masiva) — bulkUpdateTshirtsAction lo valida/parsea con
// parseVariantStockInput. Como editar `variants` en Edición Masiva
// reemplaza TODAS las variantes de la camiseta (borra y recrea, ver
// bulkUpdateTshirtsAction), el inventario es obligatorio para cada una acá
// — el cliente (BulkEditCard/TshirtFieldOverridesPanel) prellena con el
// stock ACTUAL de las que ya existían, nunca las deja vacías a ciegas.
export type BulkEditVariantInput = { color: string; size: string; stock: string }

// Cada campo es opcional: AUSENTE significa "no tocar este campo para esta
// camiseta" (ni el override individual ni la configuración global la
// afectan); PRESENTE (resuelto en el cliente — ver BulkEditForm: override
// individual de la tarjeta si lo tiene, si no el valor de "Configuración
// global" si está activado) es el valor definitivo a aplicar. La Server
// Function ya no distingue "global" de "individual": solo recibe, por
// camiseta, los campos que sí cambian.
export type BulkEditItemInput = {
  tshirtId: string
  name?: string
  description?: string
  price?: number
  categoryIds?: string[]
  genderIds?: string[]
  tagIds?: string[]
  variants?: BulkEditVariantInput[]
  promotionId?: string | null
  // AUSENTE = no tocar; PRESENTE = fijar made_to_order a este valor.
  madeToOrder?: boolean
}

export type BulkEditInput = {
  items: BulkEditItemInput[]
}
