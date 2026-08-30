// Formato del número de radicado de una PQRSF: PQRS-MDC-0001, PQRS-MDC-0002...
//
// La generación REAL y autoritativa ocurre en Postgres (SEQUENCE
// public.pqrsf_radicado_seq + trigger pqrsf_set_radicado, ver
// 20261007000000_pqrsf_system.sql): una secuencia es atómica ante
// inserciones concurrentes, así que el frontend nunca decide el siguiente
// número ni cuenta filas. Este helper es un ESPEJO del mismo formato para
// tests y para mostrar/derivar el radicado en la UI sin re-parsear.
//
// Debe producir exactamente el mismo string que:
//   'PQRS-MDC-' || lpad(nextval(...)::text, 4, '0')

export const RADICADO_PREFIX = 'PQRS-MDC-'

// Mismo `lpad(n, 4, '0')` de la migración: pad a 4 dígitos como mínimo, sin
// truncar si el contador supera 9999.
export function formatRadicado(sequenceValue: number): string {
  if (!Number.isInteger(sequenceValue) || sequenceValue < 1) {
    throw new Error(`Valor de secuencia de radicado inválido: ${sequenceValue}`)
  }
  return `${RADICADO_PREFIX}${String(sequenceValue).padStart(4, '0')}`
}

const RADICADO_PATTERN = /^PQRS-MDC-\d{4,}$/

export function isValidRadicado(value: string): boolean {
  return RADICADO_PATTERN.test(value.trim())
}
