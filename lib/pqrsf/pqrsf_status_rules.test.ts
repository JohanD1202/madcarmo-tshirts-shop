import { describe, expect, it } from 'vitest'
import { isValidPqrsfStatusTransition } from './pqrsf_status_rules'
import { PQRSF_STATUS_VALUES } from './pqrsf_constants'
import type { PqrsfStatus } from '@/types/database'

// Flujo forward-only: recibida -> en_revision -> respondida -> cerrada. El
// paso en_revision -> respondida NO es una transición manual: ocurre solo al
// redactar y enviar la respuesta (RPC respond_pqrsf), por lo que
// PQRSF_STATUS_TRANSITIONS.en_revision está vacío y esta función devuelve
// false para ese salto. Esta misma máquina la usa el <select> del admin y la
// validación de servidor (updatePqrsfStatus).

describe('isValidPqrsfStatusTransition', () => {
  it('permite avanzar un paso en el flujo (transiciones manuales)', () => {
    expect(isValidPqrsfStatusTransition('recibida', 'en_revision')).toBe(true)
    expect(isValidPqrsfStatusTransition('respondida', 'cerrada')).toBe(true)
  })

  it('NO permite pasar a "respondida" a mano: solo vía "Responder solicitud"', () => {
    expect(isValidPqrsfStatusTransition('en_revision', 'respondida')).toBe(false)
    expect(isValidPqrsfStatusTransition('recibida', 'respondida')).toBe(false)
  })

  it('NO permite retroceder', () => {
    expect(isValidPqrsfStatusTransition('en_revision', 'recibida')).toBe(false)
    expect(isValidPqrsfStatusTransition('respondida', 'en_revision')).toBe(false)
    expect(isValidPqrsfStatusTransition('cerrada', 'respondida')).toBe(false)
    expect(isValidPqrsfStatusTransition('cerrada', 'recibida')).toBe(false)
  })

  it('NO permite saltarse estados', () => {
    expect(isValidPqrsfStatusTransition('recibida', 'cerrada')).toBe(false)
    expect(isValidPqrsfStatusTransition('en_revision', 'cerrada')).toBe(false)
  })

  it('"cerrada" es terminal: no admite ninguna transición', () => {
    for (const to of PQRSF_STATUS_VALUES) {
      expect(isValidPqrsfStatusTransition('cerrada', to)).toBe(false)
    }
  })

  it('mantener el mismo estado no es una transición válida', () => {
    for (const status of PQRSF_STATUS_VALUES) {
      expect(isValidPqrsfStatusTransition(status, status)).toBe(false)
    }
  })

  it('un estado retirado ("en_gestion") no participa en ninguna transición', () => {
    const removed = 'en_gestion' as PqrsfStatus
    expect(isValidPqrsfStatusTransition(removed, 'respondida')).toBe(false)
    expect(isValidPqrsfStatusTransition('en_revision', removed)).toBe(false)
  })
})
