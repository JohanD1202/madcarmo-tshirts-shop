export type ComboDescriptionItem = { name: string; reference: string }

// Genera el texto de "Descripción" de un Combo a partir de los productos
// incluidos — usado por ComboForm.tsx para autocompletar ese campo en vivo
// mientras el admin arma el combo en ComboProductsPicker.tsx. Función pura
// (sin acceso a red/DOM) para poder llamarla en cada cambio sin costo ni
// efectos secundarios.
//
// Formato exacto pedido:
//   Este combo incluye
//
//   Camisetas
//
//   Nombre (Referencia: REFERENCIA)
//   ...
//
//   Gorras
//
//   Nombre (Referencia: REFERENCIA)
//   ...
//
// Una sección (encabezado + lista) se omite por completo si no tiene
// productos — nunca "Camisetas"/"Gorras" vacío. Sin ningún producto todavía
// (combo recién empezado a armar en el Admin) devuelve '' en vez del
// encabezado solo — mantiene el campo Descripción realmente vacío hasta que
// haya algo que describir, en vez de mostrar "Este combo incluye" sin nada
// debajo.
export function generateComboDescription(tshirts: ComboDescriptionItem[], caps: ComboDescriptionItem[]): string {
  if (tshirts.length === 0 && caps.length === 0) return ''

  const blocks: string[] = ['Este combo incluye']

  if (tshirts.length > 0) {
    blocks.push('Camisetas')
    blocks.push(tshirts.map((item) => `${item.name} (Referencia: ${item.reference})`).join('\n'))
  }

  if (caps.length > 0) {
    blocks.push('Gorras')
    blocks.push(caps.map((item) => `${item.name} (Referencia: ${item.reference})`).join('\n'))
  }

  return blocks.join('\n\n')
}
