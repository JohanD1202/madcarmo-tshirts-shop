import { describe, expect, it } from 'vitest'
import { isValidOrderStatusTransition, validateOrderStatusChangeFields } from './order_status_rules'
import { ORDER_STATUS_VALUES } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'

describe('isValidOrderStatusTransition', () => {
  it('permite el flujo normal completo', () => {
    expect(isValidOrderStatusTransition('confirmed', 'packed')).toBe(true)
    expect(isValidOrderStatusTransition('packed', 'shipped')).toBe(true)
    expect(isValidOrderStatusTransition('shipped', 'delivered')).toBe(true)
  })

  it('permite cancelar desde confirmed/packed/shipped', () => {
    expect(isValidOrderStatusTransition('confirmed', 'cancelled')).toBe(true)
    expect(isValidOrderStatusTransition('packed', 'cancelled')).toBe(true)
    expect(isValidOrderStatusTransition('shipped', 'cancelled')).toBe(true)
  })

  it('no permite cancelar desde delivered ni cancelled', () => {
    expect(isValidOrderStatusTransition('delivered', 'cancelled')).toBe(false)
    expect(isValidOrderStatusTransition('cancelled', 'cancelled')).toBe(false)
  })

  it('no permite saltarse pasos del flujo', () => {
    expect(isValidOrderStatusTransition('confirmed', 'shipped')).toBe(false)
    expect(isValidOrderStatusTransition('confirmed', 'delivered')).toBe(false)
    expect(isValidOrderStatusTransition('packed', 'delivered')).toBe(false)
  })

  it('no permite retroceder en el flujo', () => {
    expect(isValidOrderStatusTransition('shipped', 'packed')).toBe(false)
    expect(isValidOrderStatusTransition('packed', 'confirmed')).toBe(false)
    expect(isValidOrderStatusTransition('delivered', 'shipped')).toBe(false)
  })

  it('delivered y cancelled son estados finales: ninguna transición sale de ahí', () => {
    for (const to of ORDER_STATUS_VALUES) {
      expect(isValidOrderStatusTransition('delivered', to)).toBe(false)
      expect(isValidOrderStatusTransition('cancelled', to)).toBe(false)
    }
  })

  it('no existe transición hacia "pending": ese estado ya no es alcanzable', () => {
    // 'pending' ya no es un OrderStatus válido en TypeScript — este test
    // documenta explícitamente ese requisito ("no debe existir ningún
    // pedido nuevo con estado Pendiente") aunque el compilador ya lo
    // impida en tiempo de compilación.
    expect(ORDER_STATUS_VALUES).not.toContain('pending')
    expect(ORDER_STATUS_VALUES).toEqual(['confirmed', 'packed', 'shipped', 'delivered', 'cancelled'])
  })
})

describe('validateOrderStatusChangeFields', () => {
  it('exige número de guía y transportadora para pasar a shipped', () => {
    expect(validateOrderStatusChangeFields('shipped', {})).toMatch(/guía/i)
    expect(validateOrderStatusChangeFields('shipped', { trackingNumber: '123' })).toMatch(/transportadora/i)
    expect(validateOrderStatusChangeFields('shipped', { trackingNumber: '', carrierInfo: 'Servientrega' })).toMatch(/guía/i)
  })

  it('rechaza espacios en blanco como si estuvieran vacíos', () => {
    expect(validateOrderStatusChangeFields('shipped', { trackingNumber: '   ', carrierInfo: 'Servientrega' })).toMatch(/guía/i)
    expect(validateOrderStatusChangeFields('shipped', { trackingNumber: '123', carrierInfo: '   ' })).toMatch(/transportadora/i)
  })

  it('acepta shipped cuando ambos campos están completos', () => {
    expect(validateOrderStatusChangeFields('shipped', { trackingNumber: '123456789', carrierInfo: 'Servientrega' })).toBeNull()
  })

  it('packed no exige ningún campo (la foto es opcional)', () => {
    expect(validateOrderStatusChangeFields('packed', {})).toBeNull()
  })

  it('delivered y cancelled no exigen ningún campo', () => {
    const statuses: OrderStatus[] = ['delivered', 'cancelled']
    for (const status of statuses) {
      expect(validateOrderStatusChangeFields(status, {})).toBeNull()
    }
  })
})
