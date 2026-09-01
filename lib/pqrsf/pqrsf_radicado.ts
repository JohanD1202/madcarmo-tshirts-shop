// Formato del número de radicado de una PQRSF: PQRSF-MDC-0001, PQRSF-MDC-0002...
//
// La generación REAL y autoritativa ocurre en Postgres (SEQUENCE
// public.pqrsf_radicado_seq + trigger pqrsf_set_radicado, ver
// 20261007000000_pqrsf_system.sql y el cambio de prefijo en
// 20261008000000): una secuencia es atómica ante inserciones concurrentes,
// así que el frontend nunca decide el siguiente número ni cuenta filas. Este
// helper es un ESPEJO del mismo formato para tests y para mostrar/derivar el
// radicado en la UI sin re-parsear.
//
// Debe producir exactamente el mismo string que:
//   'PQRSF-MDC-' || lpad(nextval(...)::text, 4, '0')

export const RADICADO_PREFIX = 'PQRSF-MDC-'

// Mismo `lpad(n, 4, '0')` de la migración: pad a 4 dígitos como mínimo, sin
// truncar si el contador supera 9999.
export function formatRadicado(sequenceValue: number): string {
  if (!Number.isInteger(sequenceValue) || sequenceValue < 1) {
    throw new Error(`Valor de secuencia de radicado inválido: ${sequenceValue}`)
  }
  return `${RADICADO_PREFIX}${String(sequenceValue).padStart(4, '0')}`
}

// Acepta el prefijo nuevo (PQRSF-MDC-) y el HISTÓRICO (PQRS-MDC-): la migración
// 20261008000000 no reescribe radicados ya emitidos, así que la consulta
// pública de estado debe seguir validando los antiguos. La `F` opcional cubre
// ambos casos.
const RADICADO_PATTERN = /^PQRSF?-MDC-\d{4,}$/

export function isValidRadicado(value: string): boolean {
  return RADICADO_PATTERN.test(value.trim())
}
