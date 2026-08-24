import type { DocumentType } from '@/types/database'

// Única fuente de verdad para "¿este número de documento es válido para
// este tipo?" — antes duplicada casi al carácter entre
// checkout_validation.ts (comprador Y destinatario) y account_actions.ts
// (Datos Personales), las tres con el MISMO regex genérico
// /^[A-Za-z0-9-]{4,15}$/ sin importar el tipo de documento elegido (una
// cédula podía "validar" con letras, un NIT con espacios, etc.). Cada tipo
// tiene acá su propia clase de caracteres — la única diferencia real entre
// tipos de documento colombianos — sin inventar límites de longitud
// nuevos: se conserva el mismo rango 4-15 que ya aceptaba el regex
// genérico anterior, así que ningún documento antes válido deja de serlo
// por este cambio.
//   - CC / CE: solo dígitos — la cédula de ciudadanía y la de extranjería
//     son siempre numéricas, nunca llevan letras ni guiones.
//   - NIT: dígitos, con dígito de verificación opcional separado por guion
//     (ej. "900123456-7") — el único de los cinco tipos que sí usa guion.
//   - PPT / Pasaporte: alfanumérico — ni el Permiso por Protección Temporal
//     ni los pasaportes de otros países siguen un único formato numérico,
//     así que acotar más que "alfanumérico, 4-15 caracteres" sería una
//     restricción arbitraria sin respaldo.
const DOCUMENT_NUMBER_PATTERNS: Record<DocumentType, RegExp> = {
  CC: /^[0-9]{4,15}$/,
  CE: /^[0-9]{4,15}$/,
  NIT: /^[0-9]{4,15}(-[0-9])?$/,
  PPT: /^[A-Za-z0-9]{4,15}$/,
  PA: /^[A-Za-z0-9]{4,15}$/,
}

// Reemplaza los distintos `Set`/array de valores válidos que cada llamador
// armaba por su cuenta (ver DOCUMENT_TYPES en checkout_validation.ts /
// account_actions.ts) — un `value is DocumentType` deja además que el
// caller angoste el tipo sin un cast aparte.
export function isValidDocumentType(value: string): value is DocumentType {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_NUMBER_PATTERNS, value)
}

// `documentType` recibe cualquier string (el valor crudo de un <select> o
// de FormData.get) — nunca asume que ya es un DocumentType válido, así que
// un tipo vacío o desconocido simplemente invalida el número (no se puede
// aplicar ninguna regla sin saber a qué tipo pertenece). Hace su propio
// trim(): ningún caller necesita recordar normalizar antes de llamar.
export function isValidDocumentNumber(documentType: string, documentNumber: string): boolean {
  if (!isValidDocumentType(documentType)) return false
  return DOCUMENT_NUMBER_PATTERNS[documentType].test(documentNumber.trim())
}
