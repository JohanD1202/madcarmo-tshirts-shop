// Tipos e input compartidos entre BulkEditCapForm (cliente) y
// bulkUpdateCapsAction (servidor). En archivo aparte y SIN 'use server' —
// mismo motivo que admin_tshirts_bulk_edit_types.ts.

// Cada campo es opcional: AUSENTE significa "no tocar este campo para esta
// gorra" — mismo contrato que BulkEditItemInput. A diferencia de camisetas,
// sin indirección "override individual > global activado > no tocar": el
// cliente (BulkEditCapForm) ya resuelve cada campo directamente en el draft
// de cada tarjeta antes de armar este input (ver comentario ahí).
export type BulkEditCapItemInput = {
  capId: string
  name?: string
  description?: string
  price?: number
  genderId?: string
}

export type BulkEditCapInput = {
  items: BulkEditCapItemInput[]
}
