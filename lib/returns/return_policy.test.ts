import { describe, expect, it } from 'vitest'
import {
  RETRACTO_WINDOW_BUSINESS_DAYS,
  WARRANTY_WINDOW_CALENDAR_DAYS,
  claimTypeForReason,
  isReasonWithinWindow,
  isWithinRetractoWindow,
  isWithinWarrantyWindow,
  anyReturnWindowOpen,
  retractoWindowDeadline,
  warrantyWindowDeadline,
  reasonWindowDeadline,
  returnClaimTypes,
} from './return_policy'
import { bogotaParts } from '@/lib/utils/bogota_time'

// Fechas de pared de Bogotá (UTC-5, sin DST). 2026-08-03 = lunes.
const DELIVERED_MON = '2026-08-03T14:00:00-05:00'

describe('constantes de ventana', () => {
  it('retracto = 5 días hábiles, garantía = 90 días calendario', () => {
    expect(RETRACTO_WINDOW_BUSINESS_DAYS).toBe(5)
    expect(WARRANTY_WINDOW_CALENDAR_DAYS).toBe(90)
  })
})

describe('claimTypeForReason', () => {
  it('talla/color/retracto/otro -> retracto', () => {
    expect(claimTypeForReason('talla_incorrecta')).toBe('retracto')
    expect(claimTypeForReason('color_incorrecto')).toBe('retracto')
    expect(claimTypeForReason('retracto')).toBe('retracto')
    expect(claimTypeForReason('otro')).toBe('retracto')
  })

  it('equivocado/averiado/defecto/no_cumple -> garantía', () => {
    expect(claimTypeForReason('producto_equivocado')).toBe('garantia')
    expect(claimTypeForReason('producto_averiado')).toBe('garantia')
    expect(claimTypeForReason('defecto_fabrica')).toBe('garantia')
    expect(claimTypeForReason('no_cumple_descripcion')).toBe('garantia')
  })
})

describe('returnClaimTypes (clasificación de una devolución entera)', () => {
  it('solo retracto', () => {
    expect(returnClaimTypes(['talla_incorrecta', 'color_incorrecto'])).toEqual(['retracto'])
  })

  it('solo garantía', () => {
    expect(returnClaimTypes(['defecto_fabrica'])).toEqual(['garantia'])
  })

  it('mezcla -> ambos, retracto primero', () => {
    expect(returnClaimTypes(['defecto_fabrica', 'talla_incorrecta'])).toEqual(['retracto', 'garantia'])
  })

  it('sin motivos -> []', () => {
    expect(returnClaimTypes([])).toEqual([])
  })
})

describe('ventana de retracto (5 días hábiles)', () => {
  it('dentro de los 5 días hábiles -> abierta; al 6º -> cerrada', () => {
    expect(isWithinRetractoWindow(DELIVERED_MON, '2026-08-10T09:00:00-05:00')).toBe(true) // 5 hábiles
    expect(isWithinRetractoWindow(DELIVERED_MON, '2026-08-11T09:00:00-05:00')).toBe(false) // 6 hábiles
  })
})

describe('ventana de garantía (90 días calendario)', () => {
  it('a los 8 días de calendario sigue abierta', () => {
    expect(isWithinWarrantyWindow(DELIVERED_MON, '2026-08-11T09:00:00-05:00')).toBe(true)
  })

  it('exactamente al día 90 sigue abierta; al 91 se cierra', () => {
    expect(isWithinWarrantyWindow(DELIVERED_MON, '2026-11-01T09:00:00-05:00')).toBe(true) // 90 días
    expect(isWithinWarrantyWindow(DELIVERED_MON, '2026-11-02T09:00:00-05:00')).toBe(false) // 91 días
  })

  it('sin fecha de entrega -> cerrada', () => {
    expect(isWithinWarrantyWindow(null)).toBe(false)
    expect(isWithinWarrantyWindow('no-es-fecha')).toBe(false)
  })
})

describe('isReasonWithinWindow — cada motivo con SU ventana', () => {
  it('pasados 5 días hábiles: retracto cerrado, garantía abierta', () => {
    const now = '2026-08-11T09:00:00-05:00'
    expect(isReasonWithinWindow('talla_incorrecta', DELIVERED_MON, now)).toBe(false)
    expect(isReasonWithinWindow('defecto_fabrica', DELIVERED_MON, now)).toBe(true)
  })

  it('pasados 90 días: ambas cerradas', () => {
    const now = '2026-12-01T09:00:00-05:00'
    expect(isReasonWithinWindow('talla_incorrecta', DELIVERED_MON, now)).toBe(false)
    expect(isReasonWithinWindow('defecto_fabrica', DELIVERED_MON, now)).toBe(false)
  })
})

describe('fechas límite de ventana (solo presentación)', () => {
  it('retracto: entrega (lunes) + 5 días hábiles cae el lunes siguiente', () => {
    const deadline = retractoWindowDeadline(DELIVERED_MON)
    const parts = bogotaParts(deadline as string)
    // 2026-08-03 lunes + 5 hábiles (mar, mié, jue, vie, lun) = 2026-08-10.
    expect([parts.year, parts.month, parts.day]).toEqual([2026, 8, 10])
  })

  it('garantía: entrega + 90 días calendario', () => {
    const deadline = warrantyWindowDeadline(DELIVERED_MON)
    const parts = bogotaParts(deadline as string)
    expect([parts.year, parts.month, parts.day]).toEqual([2026, 11, 1])
  })

  it('reasonWindowDeadline usa la ventana del régimen del motivo', () => {
    expect(reasonWindowDeadline('talla_incorrecta', DELIVERED_MON)).toBe(retractoWindowDeadline(DELIVERED_MON))
    expect(reasonWindowDeadline('defecto_fabrica', DELIVERED_MON)).toBe(warrantyWindowDeadline(DELIVERED_MON))
  })

  it('sin fecha de entrega -> null', () => {
    expect(retractoWindowDeadline(null)).toBeNull()
    expect(warrantyWindowDeadline('no-es-fecha')).toBeNull()
  })
})

describe('anyReturnWindowOpen', () => {
  it('true mientras cualquiera de las dos ventanas siga abierta', () => {
    expect(anyReturnWindowOpen(DELIVERED_MON, '2026-08-04T09:00:00-05:00')).toBe(true) // ambas
    expect(anyReturnWindowOpen(DELIVERED_MON, '2026-08-11T09:00:00-05:00')).toBe(true) // solo garantía
    expect(anyReturnWindowOpen(DELIVERED_MON, '2026-12-01T09:00:00-05:00')).toBe(false) // ninguna
  })
})
