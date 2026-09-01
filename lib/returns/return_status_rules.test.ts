import { describe, expect, it } from 'vitest'
import {
  isValidReturnStatusTransition,
  validateReturnStatusChangeFields,
} from './return_status_rules'
import {
  RETURN_ACTIVE_STATUS_OPTIONS,
  RETURN_RETIRED_STATUSES,
  returnStatusSendsCustomerEmail,
} from './return_constants'

// Flujo activo definitivo (ver RETURN_STATUS_TRANSITIONS):
//   solicitud_recibida -> en_revision
//   en_revision -> (rechazada | en_transito)
//   en_transito -> recibida
//   recibida -> (aceptada_y_reembolsada | rechazada)
//   rechazada -> cerrada ; aceptada_y_reembolsada -> cerrada

describe('rechazo desde "En revisión"', () => {
  it('en_revision -> rechazada es válido', () => {
    expect(isValidReturnStatusTransition('en_revision', 'rechazada')).toBe(true)
  })

  it('en_revision -> en_transito sigue siendo válido', () => {
    expect(isValidReturnStatusTransition('en_revision', 'en_transito')).toBe(true)
  })

  it('rechazada -> cerrada es válido', () => {
    expect(isValidReturnStatusTransition('rechazada', 'cerrada')).toBe(true)
  })

  it('una solicitud ya rechazada NO puede pasar a en_transito', () => {
    expect(isValidReturnStatusTransition('rechazada', 'en_transito')).toBe(false)
  })

  it('no se puede saltar de en_revision directo a recibida', () => {
    expect(isValidReturnStatusTransition('en_revision', 'recibida')).toBe(false)
  })
})

describe('rechazo tras la inspección física', () => {
  it('recibida -> rechazada es válido', () => {
    expect(isValidReturnStatusTransition('recibida', 'rechazada')).toBe(true)
  })

  it('recibida -> aceptada_y_reembolsada sigue siendo válido', () => {
    expect(isValidReturnStatusTransition('recibida', 'aceptada_y_reembolsada')).toBe(true)
  })

  it('recibida ya no ofrece no_aceptada en el flujo activo (se unificó en rechazada)', () => {
    expect(isValidReturnStatusTransition('recibida', 'no_aceptada')).toBe(false)
  })
})

describe('motivo del rechazo obligatorio', () => {
  it('rechazada sin nota -> error', () => {
    expect(validateReturnStatusChangeFields('rechazada', {})).toMatch(/motivo del rechazo/i)
    expect(validateReturnStatusChangeFields('rechazada', { note: '   ' })).toMatch(/motivo del rechazo/i)
  })

  it('rechazada con nota -> ok', () => {
    expect(
      validateReturnStatusChangeFields('rechazada', { note: 'Fuera del plazo de retracto.' })
    ).toBeNull()
  })
})

describe('catálogos', () => {
  it('rechazada está en el flujo activo; no_aceptada quedó retirada', () => {
    const activeValues = RETURN_ACTIVE_STATUS_OPTIONS.map((o) => o.value)
    expect(activeValues).toContain('rechazada')
    expect(activeValues).not.toContain('no_aceptada')
    expect(RETURN_RETIRED_STATUSES).toContain('no_aceptada')
    expect(RETURN_RETIRED_STATUSES).not.toContain('rechazada')
  })

  it('rechazada envía correo al cliente; cerrada no', () => {
    expect(returnStatusSendsCustomerEmail('rechazada')).toBe(true)
    expect(returnStatusSendsCustomerEmail('cerrada')).toBe(false)
  })
})
