// Tipos e input compartidos entre BulkCapForm (cliente) y
// createCapsBulkAction (servidor). En archivo aparte y SIN 'use server' —
// mismo motivo que admin_tshirts_bulk_types.ts.

// Mismo tope que Carga Masiva de camisetas (MAX_BULK_TSHIRTS).
export const MAX_BULK_CAPS = 30

// A diferencia de BulkTshirtItemInput, sin variants/promotionId: Gorras no
// tiene esos campos. `genderId` es singular (no genderIds) porque
// cap.gender_id es una FK obligatoria de uno-a-uno. `color`/`colorHex` son
// obligatorios (una gorra siempre tiene un único color, ver Cap.color en
// types/database.ts) y `categoryIds` también (colección obligatoria, igual
// que camisetas); `tagIds` es el único campo opcional. Cada item ya llega
// con estos campos resueltos en el cliente (override de su tarjeta si lo
// tiene, si no la "Configuración para todas las gorras" — ver
// CapFieldOverridesPanel/BulkCapGlobalConfigForm/BulkCapForm).
export type BulkCapItemInput = {
  // Generado en el cliente (crypto.randomUUID()) al subir la imagen
  // principal — misma técnica que BulkTshirtItemInput.tshirtId.
  capId: string
  name: string
  description: string
  images: string[]
  price: number
  // stock viaja como string crudo (mismo criterio que BulkVariantInput de
  // camisetas) — createCapsBulkAction lo valida/parsea con
  // parseVariantStockInput antes de crear nada.
  stock: string
  genderId: string
  color: string
  colorHex: string
  categoryIds: string[]
  tagIds?: string[]
  // Compartidos por todas las gorras del lote (config global). Opcionales a
  // nivel de tipo — createCapsBulkAction asume isVisible=true /
  // madeToOrder=false cuando faltan.
  isVisible?: boolean
  madeToOrder?: boolean
}

export type BulkCapCreateInput = {
  items: BulkCapItemInput[]
}
