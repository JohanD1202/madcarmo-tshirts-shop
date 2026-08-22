import { describe, expect, it } from 'vitest'
import { EMPTY_BUYER_INFO, isBuyerInfoEmpty } from './checkout_storage'

describe('isBuyerInfoEmpty', () => {
  it('un CheckoutBuyerInfo recién inicializado se considera vacío', () => {
    expect(isBuyerInfoEmpty(EMPTY_BUYER_INFO)).toBe(true)
    expect(isBuyerInfoEmpty({ ...EMPTY_BUYER_INFO })).toBe(true)
  })

  it('cualquier campo de customer con contenido deja de considerarse vacío', () => {
    const data = { ...EMPTY_BUYER_INFO, customer: { ...EMPTY_BUYER_INFO.customer, firstName: 'Juan' } }
    expect(isBuyerInfoEmpty(data)).toBe(false)
  })

  it('cualquier campo de shippingAddress con contenido deja de considerarse vacío', () => {
    const data = { ...EMPTY_BUYER_INFO, shippingAddress: { ...EMPTY_BUYER_INFO.shippingAddress, city: 'Bogotá' } }
    expect(isBuyerInfoEmpty(data)).toBe(false)
  })

  it('marcar ageConfirmed/habeasDataAccepted también cuenta como no vacío', () => {
    expect(isBuyerInfoEmpty({ ...EMPTY_BUYER_INFO, ageConfirmed: true })).toBe(false)
    expect(isBuyerInfoEmpty({ ...EMPTY_BUYER_INFO, habeasDataAccepted: true })).toBe(false)
  })
})
