import { describe, expect, it } from 'vitest'
import {
  isWithinReturnWindow,
  isOrderReturnEligible,
  returnableQuantity,
} from './return_eligibility'
import { RETURN_WINDOW_BUSINESS_DAYS } from './return_constants'

// ============================================================
// Ventana de solicitud de devolución = 5 días hábiles EXACTOS desde el
// instante en que el pedido pasó a 'delivered' (orders.delivered_at).
// Nunca desde created_at / paid_at / fecha de envío.
// ============================================================
// Fechas de referencia en hora de pared de Bogotá (UTC-5, sin DST):
//   2026-08-03 = lunes ... 2026-08-07 = viernes
//   2026-08-08 sáb, 2026-08-09 dom, 2026-08-10 = lunes, 2026-08-11 = martes
// Se usan strings ISO con offset explícito "-05:00" para que el resultado
// sea idéntico en cualquier zona horaria del runner (mismo criterio que
// lib/pqrsf/pqrsf_deadline.test.ts).

const DELIVERED_MON = '2026-08-03T14:00:00-05:00' // lunes 3 ago, 14:00 Bogotá

describe('isWithinReturnWindow — plazo anclado a delivered_at', () => {
  it('la constante de la ventana es 5', () => {
    expect(RETURN_WINDOW_BUSINESS_DAYS).toBe(5)
  })

  it('1. pedido recién cambiado a "Entregado" -> dentro del plazo (0 días hábiles)', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, '2026-08-03T16:30:00-05:00')).toBe(true)
  })

  it('1b. entregado hace un instante, misma marca de tiempo -> dentro del plazo', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, DELIVERED_MON)).toBe(true)
  })

  it('2. 1 día hábil transcurrido (martes) -> disponible', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, '2026-08-04T09:00:00-05:00')).toBe(true)
  })

  it('3. 4 días hábiles transcurridos (viernes) -> disponible', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, '2026-08-07T09:00:00-05:00')).toBe(true)
  })

  it('4a. exactamente 5 días hábiles (lunes siguiente) -> todavía disponible (último día)', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, '2026-08-10T09:00:00-05:00')).toBe(true)
  })

  it('4b. 6 días hábiles (martes siguiente) -> vencido', () => {
    expect(isWithinReturnWindow(DELIVERED_MON, '2026-08-11T09:00:00-05:00')).toBe(false)
  })

  it('5. sábado y domingo no descuentan días del plazo', () => {
    // Entregado el viernes; el lunes solo ha transcurrido 1 día hábil pese
    // a haber pasado 3 días de calendario.
    const deliveredFri = '2026-08-07T14:00:00-05:00'
    expect(isWithinReturnWindow(deliveredFri, '2026-08-10T09:00:00-05:00')).toBe(true)
    // Viernes siguiente = 5 días hábiles (2 fines de semana atravesados)
    // -> aún dentro; lunes posterior = 6 -> vencido.
    expect(isWithinReturnWindow(deliveredFri, '2026-08-14T23:00:00-05:00')).toBe(true)
    expect(isWithinReturnWindow(deliveredFri, '2026-08-17T09:00:00-05:00')).toBe(false)
  })

  it('6. el plazo arranca en la entrega, NO en la creación del pedido', () => {
    // Un pedido creado hace más de un mes pero entregado hoy tiene los 5
    // días hábiles completos: la función solo recibe delivered_at.
    const deliveredToday = '2026-08-30T10:00:00-05:00'
    expect(isWithinReturnWindow(deliveredToday, '2026-08-30T12:00:00-05:00')).toBe(true)
    // Y a la inversa: si la ENTREGA fue hace más de 5 días hábiles, vence
    // aunque el pedido sea reciente.
    expect(isWithinReturnWindow('2026-08-03T10:00:00-05:00', '2026-08-13T10:00:00-05:00')).toBe(false)
  })

  it('entrega registrada "en el futuro" -> nunca vencida', () => {
    expect(isWithinReturnWindow('2026-08-20T10:00:00-05:00', '2026-08-10T10:00:00-05:00')).toBe(true)
  })

  it('delivered_at ausente o inválido -> no elegible (no "vencido silencioso")', () => {
    expect(isWithinReturnWindow(null, DELIVERED_MON)).toBe(false)
    expect(isWithinReturnWindow(undefined, DELIVERED_MON)).toBe(false)
    expect(isWithinReturnWindow('no-es-fecha', DELIVERED_MON)).toBe(false)
  })
})

describe('isOrderReturnEligible — estado + ventana (retracto O garantía)', () => {
  it('solo un pedido "delivered" dentro de la ventana es elegible', () => {
    expect(isOrderReturnEligible('delivered', DELIVERED_MON, '2026-08-04T09:00:00-05:00')).toBe(true)
  })

  it('un pedido no entregado nunca es elegible, tenga la fecha que tenga', () => {
    expect(isOrderReturnEligible('shipped', DELIVERED_MON, '2026-08-04T09:00:00-05:00')).toBe(false)
    expect(isOrderReturnEligible('confirmed', null, '2026-08-04T09:00:00-05:00')).toBe(false)
  })

  it('vencida la ventana de retracto pero dentro de los 90 días -> sigue elegible (garantía)', () => {
    // 8 días de calendario después de la entrega: retracto vencido, garantía viva.
    expect(isOrderReturnEligible('delivered', DELIVERED_MON, '2026-08-11T09:00:00-05:00')).toBe(true)
  })

  it('pedido entregado pero fuera de AMBAS ventanas (>90 días) -> no elegible', () => {
    expect(isOrderReturnEligible('delivered', DELIVERED_MON, '2026-12-01T09:00:00-05:00')).toBe(false)
  })
})

describe('returnableQuantity', () => {
  it('resta lo ya devuelto y nunca baja de 0', () => {
    expect(returnableQuantity(3, 1)).toBe(2)
    expect(returnableQuantity(2, 2)).toBe(0)
    expect(returnableQuantity(2, 5)).toBe(0)
  })
})
