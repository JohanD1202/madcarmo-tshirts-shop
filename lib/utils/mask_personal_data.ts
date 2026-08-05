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
