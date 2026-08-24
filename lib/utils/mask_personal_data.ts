// Enmascarado de datos personales para /rastrear-pedido — la búsqueda ya
// exige referencia + cédula del comprador (ver get_order_tracking), pero
// aun con esos dos datos correctos no se muestra la información completa
// del destinatario. Funciones puras, reutilizables desde cualquier
// componente que necesite el mismo criterio (no viven dentro de un
// componente React).

// "Juan David Pérez Gómez" -> "Jua*** Dav*** Pér*** Góm***". Palabras de
// menos de 3 caracteres muestran solo su primera letra ("Al" -> "A***").
export function maskFullName(fullName: string | null): string | null {
  if (!fullName) return fullName

  return fullName
    .trim()
    .split(/\s+/)
    .map((word) => `${word.slice(0, word.length < 3 ? 1 : 3)}***`)
    .join(' ')
}

// "3204567890" -> "320*****90" (primeros 3 dígitos + últimos 2, resto
// enmascarado). Menos de 5 caracteres no alcanza para dejar un tramo
// intermedio sin revelar casi todo el número, así que se enmascara completo.
export function maskPhone(phone: string | null): string | null {
  if (!phone) return phone

  const value = phone.trim()
  if (value.length < 5) return '*'.repeat(value.length)

  const first = value.slice(0, 3)
  const last = value.slice(-2)
  return `${first}${'*'.repeat(value.length - 5)}${last}`
}

// "1234567890" -> "******7890" (últimos 4 dígitos visibles). Menos de 4
// caracteres se enmascara completo.
export function maskDocument(document: string | null): string | null {
  if (!document) return document

  const value = document.trim()
  if (value.length < 4) return '*'.repeat(value.length)

  const last4 = value.slice(-4)
  return `${'*'.repeat(value.length - 4)}${last4}`
}

// "3009998877" -> "300*******" (primeros 3 dígitos visibles, TODO el resto
// oculto — a diferencia de maskPhone, nunca revela los últimos dígitos).
// Usado específicamente para el teléfono del COMPRADOR en /rastrear-pedido
// (Card "Cliente", ver requisito "mostrar los primeros 3 dígitos, ocultar
// los restantes"): el teléfono de ENTREGA (shipping_phone) sigue
// enmascarándose con maskPhone, sin cambios — son dos personas y dos
// criterios de ocultamiento distintos pedidos para esta tarea, no el mismo
// dato mostrado dos veces.
export function maskPhonePrefixOnly(phone: string | null): string | null {
  if (!phone) return phone

  const value = phone.trim()
  if (value.length <= 3) return '*'.repeat(value.length)

  return `${value.slice(0, 3)}${'*'.repeat(value.length - 3)}`
}

// "1234567890" -> "1234****90" (primeros 4 + últimos 2 visibles, medio
// oculto) — distinto de maskDocument (que solo revela los últimos 4).
// Usado específicamente para el documento del COMPRADOR en /rastrear-pedido
// (Card "Cliente", ver requisito "primeros 4 ... últimos 2 ... ocultar lo
// que queda en medio"): el documento del DESTINATARIO sigue
// enmascarándose con maskDocument, sin cambios. Longitud <= 6 no deja
// ningún carácter intermedio por ocultar (4 + 2 = 6), así que se enmascara
// completo en vez de revelarlo entero.
export function maskDocumentMiddle(document: string | null): string | null {
  if (!document) return document

  const value = document.trim()
  if (value.length <= 6) return '*'.repeat(value.length)

  const first = value.slice(0, 4)
  const last = value.slice(-2)
  return `${first}${'*'.repeat(value.length - 6)}${last}`
}

// "Barrio Victoria" -> "Bar**** Vic****" (cada palabra por separado:
// primeras 3 letras + sufijo fijo de 4 asteriscos). Palabras de 3
// caracteres o menos muestran solo su primera letra, mismo criterio que
// maskFullName ("del" -> "del****" porque no es MENOS de 3; "Al" ->
// "A****" porque sí lo es). Usado para shipping_neighborhood en
// /rastrear-pedido: misma razón que la dirección exacta no se muestra —
// una ubicación aproximada basta para el comprador, sin revelar el barrio
// completo a quien solo conoce referencia + cédula.
export function maskWithPrefix(value: string | null): string | null {
  if (!value) return value

  return value
    .trim()
    .split(/\s+/)
    .map((word) => `${word.slice(0, word.length < 3 ? 1 : 3)}****`)
    .join(' ')
}
