// Tipos e input compartidos entre BulkCapForm (cliente) y
// createCapsBulkAction (servidor). En archivo aparte y SIN 'use server' —
// mismo motivo que admin_tshirts_bulk_types.ts.

// Mismo tope que Carga Masiva de camisetas (MAX_BULK_TSHIRTS).
export const MAX_BULK_CAPS = 30

// A diferencia de BulkTshirtItemInput, sin categoryIds/tagIds/variants/
// promotionId: Gorras no tiene esos campos. `genderId` es singular (no
// genderIds) porque cap.gender_id es una FK obligatoria de uno-a-uno — cada
// tarjeta del lote ya trae su propio precio/género directamente (sin
// indirección de "configuración global + override", ver BulkCapForm): con
// solo 2 campos variables no amerita esa complejidad, a diferencia de
// camisetas (precio/colección/género/etiquetas/variantes/promoción).
export type BulkCapItemInput = {
  // Generado en el cliente (crypto.randomUUID()) al subir la imagen
  // principal — misma técnica que BulkTshirtItemInput.tshirtId.
  capId: string
  name: string
  description: string
  images: string[]
  price: number
  genderId: string
}

export type BulkCapCreateInput = {
  items: BulkCapItemInput[]
}
