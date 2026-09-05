import { describe, expect, it } from 'vitest'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import { buildPrepareWompiPaymentParams } from './checkout_order_payload'

// buildPrepareWompiPaymentParams es la única función que arma lo que el
// navegador envía a prepare_wompi_payment — estos tests prueban el
// requisito de seguridad central del cupón (14/15, "manipulación del
// descuento/total desde frontend"): el payload NUNCA incluye un
// porcentaje, un monto de descuento ni un total, solo el CÓDIGO que el
// comprador tecleó. El servidor (prepare_wompi_payment) es quien decide
// cuánto vale ese código.
function makeBuyerInfo(): CheckoutBuyerInfo {
  return {
    customer: {
      firstName: 'Ana',
      secondName: '',
      lastName: 'Gómez',
      secondLastName: '',
      email: 'ana@example.com',
      phone: '3001234567',
      documentType: 'CC',
      documentNumber: '123456789',
    },
    shippingAddress: {
      department: 'Antioquia',
      city: 'Medellín',
      address: 'Calle falsa 123',
      neighborhood: 'El Poblado',
      complement: '',
      phone: '3001234567',
    },
    recipient: { name: 'Ana Gómez', editedManually: false, documentType: 'CC', documentNumber: '123456789' },
    notes: '',
    ageConfirmed: true,
    habeasDataAccepted: true,
    saveAddressForFuture: false,
  }
}

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'tshirt-1',
    variantId: 'variant-m-negro',
    name: 'Camiseta X',
    reference: 'MDC-0001',
    color: 'Negro',
    size: 'M',
    price: 50000,
    originalPrice: 50000,
    freeShipping: false,
    image: '/image.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

describe('buildPrepareWompiPaymentParams — cupón de descuento', () => {
  it('sin cupón aplicado -> p_discount_code ausente del payload', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()])

    expect(params).not.toHaveProperty('p_discount_code')
  })

  it('cupón vacío/solo espacios -> tratado igual que "sin cupón" (p_discount_code ausente)', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], '   ')

    expect(params).not.toHaveProperty('p_discount_code')
  })

  it('con cupón aplicado -> se envía el código tal cual, y NUNCA un porcentaje/monto/total', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], 'MADCARMO10')

    expect(params.p_discount_code).toBe('MADCARMO10')
    expect(params).not.toHaveProperty('p_discount_percentage')
    expect(params).not.toHaveProperty('p_discount_amount')
    expect(params).not.toHaveProperty('p_total')
    expect(params).not.toHaveProperty('p_discount')
  })

  it('el código se recorta (trim) antes de enviarse', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], '  MADCARMO10  ')

    expect(params.p_discount_code).toBe('MADCARMO10')
  })

  it('ningún item incluye un descuento/porcentaje calculado por el cliente — solo identificadores y el snapshot cosmético existente', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], 'MADCARMO10')

    for (const item of params.p_items) {
      expect(item).not.toHaveProperty('discount')
      expect(item).not.toHaveProperty('discount_percentage')
    }
  })
})

// Medición GA4 (best-effort): estos parámetros SOLO viajan hasta
// payment_attempts.ga_client_id/ga_session_id — nunca deben cambiar nada
// del precio/cupón/total ya cubierto arriba.
describe('buildPrepareWompiPaymentParams — identidad GA4', () => {
  it('con clientId/sessionId capturados: se incluyen tal cual en el payload', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], null, 'client-1', 'session-1')

    expect(params.p_ga_client_id).toBe('client-1')
    expect(params.p_ga_session_id).toBe('session-1')
  })

  it('sin clientId/sessionId (undefined): ambos ausentes del payload, nunca string vacío/null explícito', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()])

    expect(params).not.toHaveProperty('p_ga_client_id')
    expect(params).not.toHaveProperty('p_ga_session_id')
  })

  it('clientId/sessionId null (captura falló): también quedan ausentes del payload', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], null, null, null)

    expect(params).not.toHaveProperty('p_ga_client_id')
    expect(params).not.toHaveProperty('p_ga_session_id')
  })

  it('solo uno de los dos capturado: se incluye únicamente ese', () => {
    const params = buildPrepareWompiPaymentParams(makeBuyerInfo(), [makeItem()], null, 'client-1', null)

    expect(params.p_ga_client_id).toBe('client-1')
    expect(params).not.toHaveProperty('p_ga_session_id')
  })
})
