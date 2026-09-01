// Tipos e input compartidos entre BulkEditCapForm (cliente) y
// bulkUpdateCapsAction (servidor). En archivo aparte y SIN 'use server' —
// mismo motivo que admin_tshirts_bulk_edit_types.ts.

// Cada campo es opcional: AUSENTE significa "no tocar este campo para esta
// gorra" — mismo contrato que BulkEditItemInput (camisetas). El cliente
// (BulkEditCapForm) resuelve cada campo combinando el override individual de
// su tarjeta (ver DraftCapOverrides/CapFieldOverridesPanel, el mismo panel
// que usa Carga Masiva) con "Configuración global" cuando el campo está
// activado, antes de armar este input — la Server Function ya no distingue
// "global" de "individual", solo recibe, por gorra, los campos que sí
// cambian. Como este input es un objeto TS (no FormData), la propia
// ausencia de la clave (nunca asignada a `undefined` a mano) ya distingue
// "no tocar" de "vaciar a []" para `tagIds` — sin necesitar un sentinel
// aparte tipo `tag_ids_touched` (ese sentinel solo hace falta cuando el
// transporte es FormData, ver admin_caps_actions.ts/updateCapAction).
// genderId/color/colorHex/categoryIds/tagIds se fijan siempre juntos (ver
// BulkCapCategoryModal) porque dependen entre sí, igual que en el CRUD
// individual (CapForm).
export type BulkEditCapItemInput = {
  capId: string
  name?: string
  description?: string
  price?: number
  // string crudo (mismo criterio que el resto de esta pantalla) — AUSENTE
  // significa "no tocar el inventario de esta gorra", igual que cualquier
  // otro campo opcional acá. bulkUpdateCapsAction lo valida/parsea con
  // parseVariantStockInput solo cuando sí viene.
  stock?: string
  genderId?: string
  color?: string
  colorHex?: string
  categoryIds?: string[]
  tagIds?: string[]
  // AUSENTE = no tocar; PRESENTE = fijar made_to_order a este valor.
  madeToOrder?: boolean
}

export type BulkEditCapInput = {
  items: BulkEditCapItemInput[]
}
