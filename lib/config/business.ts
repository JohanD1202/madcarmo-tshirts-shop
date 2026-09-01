// ============================================================
// Configuración de negocio — datos REALES de Madcarmo
// ============================================================
// Fuente única de verdad de los datos del negocio que aparecen en varias
// pantallas/PDF/correos. Cambiar SOLO aquí: el tutorial de devoluciones, el
// asistente de devolución, el PDF y cualquier otro consumidor leen de este
// módulo, nunca hardcodean los valores.
//
// IMPORTANTE: los valores marcados "XXXX" son PLACEHOLDERS visibles. El
// negocio todavía no entregó los datos reales de recepción de devoluciones.
// NO inventar direcciones ni identificaciones — reemplazar "XXXX" por los
// datos reales antes de producción.

// Datos del DESTINATARIO al que el cliente envía/rotula el paquete de una
// devolución (recogida en dirección específica). Se muestran en el tutorial
// "Cómo hacer las devoluciones", en el paso de recogida del asistente y en
// el PDF de la devolución.
export const RETURNS_RECIPIENT = {
  name: 'XXXX', // Nombre completo o razón social
  documentType: 'XXXX', // p. ej. "NIT" o "CC"
  documentNumber: 'XXXX',
  phone: 'XXXX',
  department: 'XXXX', // Departamento
  city: 'XXXX', // Municipio / ciudad
  address: 'XXXX', // Dirección completa de recepción
  notes: 'XXXX', // Punto de referencia / horario de recepción / indicaciones
} as const

export type ReturnsRecipient = typeof RETURNS_RECIPIENT

// ¿Ya se reemplazaron todos los placeholders? Sirve para que la UI pueda
// advertir en entornos internos que faltan datos reales (no bloquea nada).
export function isReturnsRecipientConfigured(): boolean {
  return Object.values(RETURNS_RECIPIENT).every(
    (value) => typeof value === 'string' && value.trim() !== '' && value.toUpperCase() !== 'XXXX'
  )
}

// Líneas del bloque "Destinatario" listas para pintar (omite las que sigan
// en placeholder solo si TODO está configurado; mientras haya "XXXX" se
// muestran igual, a propósito, para que se vean y se reemplacen).
export function returnsRecipientLines(): { label: string; value: string }[] {
  const r = RETURNS_RECIPIENT
  return [
    { label: 'Nombre / razón social', value: r.name },
    { label: 'Identificación', value: `${r.documentType} ${r.documentNumber}`.trim() },
    { label: 'Teléfono', value: r.phone },
    { label: 'Departamento', value: r.department },
    { label: 'Municipio', value: r.city },
    { label: 'Dirección', value: r.address },
    { label: 'Indicaciones', value: r.notes },
  ]
}
