// Tipos e input compartidos entre BulkEditForm (cliente) y
// bulkUpdateTshirtsAction (servidor). En un archivo aparte y SIN 'use
// server' por la misma razón que admin_tshirts_bulk_types.ts (Carga
// Masiva): un módulo con esa directiva solo puede exportar funciones async.

export type BulkEditItemInput = {
  tshirtId: string
  // Ausentes cuando el admin no tocó ese campo para ESTA camiseta —
  // mismo criterio que updateTshirtAction (formData.has('name')), solo que
  // acá el "formData" es un objeto plano de Server Function.
  name?: string
  description?: string
}

export type BulkEditVariantInput = { color: string; size: string }

// Cada campo global es opt-in (`enabled`): si está apagado, ninguna
// camiseta seleccionada lo toca, sin importar qué traiga `value`/los
// demás campos del bloque — a diferencia de "Configuración para todas las
// camisetas" de Carga Masiva (donde todo es obligatorio porque no hay un
// valor "actual" del que partir), en edición masiva el default es NO
// tocar nada que el admin no haya activado explícitamente.
export type BulkEditGlobalInput = {
  price: { enabled: boolean; value: number }
  category: { enabled: boolean; categoryIds: string[]; genderIds: string[]; tagIds: string[] }
  variants: { enabled: boolean; value: BulkEditVariantInput[] }
  promotion: { enabled: boolean; value: string | null }
}

export type BulkEditInput = {
  items: BulkEditItemInput[]
  global: BulkEditGlobalInput
}
