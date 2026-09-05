import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo } from '@/types/checkout'

const { callPrepareWompiPaymentRpcMock } = vi.hoisted(() => ({
  callPrepareWompiPaymentRpcMock: vi.fn(),
}))

vi.mock('./checkout_order_repository', () => ({
  callPrepareWompiPaymentRpc: callPrepareWompiPaymentRpcMock,
}))

const { prepareWompiPayment, CheckoutValidationError } = await import('./checkout_order')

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

// prepare_wompi_payment (Postgres, Fase 1) es la ÚNICA autoridad sobre si
// hay stock — este archivo no reimplementa esa lógica, solo verifica que
// un rechazo de la RPC (ej. otro cliente se llevó la última unidad) se
// propaga tal cual hacia arriba, sin nunca dejar avanzar hacia Wompi.
// startWompiPaymentAction (lib/actions/wompi_payment_actions.ts) ya
// captura esta excepción y la convierte en { ok: false, error } — cubierto
// por su propio try/catch, no repetido acá.
describe('prepareWompiPayment — fallo de reserva antes de Wompi', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('propaga el mensaje de la RPC cuando no hay stock suficiente para una variante', async () => {
    callPrepareWompiPaymentRpcMock.mockRejectedValue(new Error('No hay suficiente stock disponible para "Camiseta X" (Negro / M)'))

    await expect(prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [makeItem()] })).rejects.toThrow(
      'No hay suficiente stock disponible para "Camiseta X" (Negro / M)'
    )
  })

  it('no llama a la RPC si el formulario de comprador/envío es inválido (nunca llega a intentar reservar)', async () => {
    const invalidBuyerInfo = { ...makeBuyerInfo(), ageConfirmed: false }

    await expect(prepareWompiPayment({ buyerInfo: invalidBuyerInfo, items: [makeItem()] })).rejects.toBeInstanceOf(
      CheckoutValidationError
    )
    expect(callPrepareWompiPaymentRpcMock).not.toHaveBeenCalled()
  })

  it('no llama a la RPC si el carrito está vacío', async () => {
    await expect(prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [] })).rejects.toBeInstanceOf(CheckoutValidationError)
    expect(callPrepareWompiPaymentRpcMock).not.toHaveBeenCalled()
  })

  it('camino feliz: sin fallo de stock, devuelve los datos del intento preparado', async () => {
    callPrepareWompiPaymentRpcMock.mockResolvedValue({
      attempt_id: 'attempt-1',
      reference: 'PAY-abc123',
      amount_in_cents: 5000000,
      currency: 'COP',
    })

    const result = await prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [makeItem()] })

    expect(result).toEqual({
      attemptId: 'attempt-1',
      reference: 'PAY-abc123',
      amountInCents: 5000000,
      currency: 'COP',
    })
  })

  // Fase 4A: prepare_wompi_payment reserva gorras con el mismo mecanismo
  // (reserve_cap_variant_stock) — este archivo no repite la prueba de
  // atomicidad real (eso solo Postgres puede demostrarlo, ver
  // supabase/manual_verification/cap_stock_phase4.sql), solo confirma que
  // el error de una línea de gorra se propaga igual que el de una camiseta
  // y sigue sin redirigir a Wompi.
  it('propaga el mensaje de la RPC cuando la línea sin stock es una gorra', async () => {
    callPrepareWompiPaymentRpcMock.mockRejectedValue(new Error('No hay suficiente stock disponible para "Gorra Negra" (Negro / U)'))

    const capItem = makeItem({ productType: 'cap', productId: 'cap-1', variantId: 'cap-variant-1', size: 'U' })

    await expect(prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [capItem] })).rejects.toThrow(
      'No hay suficiente stock disponible para "Gorra Negra" (Negro / U)'
    )
  })

  it('carrito mixto camiseta+gorra: si la gorra falla, el error se propaga igual (la reserva de la camiseta se revierte en Postgres, no acá)', async () => {
    callPrepareWompiPaymentRpcMock.mockRejectedValue(new Error('No hay suficiente stock disponible para "Gorra Negra" (Negro / U)'))

    const tshirtItem = makeItem()
    const capItem = makeItem({ productType: 'cap', productId: 'cap-1', variantId: 'cap-variant-1', size: 'U' })

    await expect(prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [tshirtItem, capItem] })).rejects.toThrow(
      'No hay suficiente stock disponible para "Gorra Negra" (Negro / U)'
    )
    // Una sola llamada a la RPC con ambos items — la atomicidad "todo o
    // nada" ocurre DENTRO de esa única llamada (una transacción de
    // Postgres), nunca por lógica de reintento/composición en el cliente.
    expect(callPrepareWompiPaymentRpcMock).toHaveBeenCalledTimes(1)
  })

  it('carrito mixto camiseta+gorra: camino feliz, una sola llamada a la RPC con ambos items', async () => {
    callPrepareWompiPaymentRpcMock.mockResolvedValue({
      attempt_id: 'attempt-1',
      reference: 'PAY-abc123',
      amount_in_cents: 8000000,
      currency: 'COP',
    })

    const tshirtItem = makeItem({ quantity: 2 })
    const capItem = makeItem({ productType: 'cap', productId: 'cap-1', variantId: 'cap-variant-1', size: 'U', quantity: 1 })

    const result = await prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [tshirtItem, capItem] })

    expect(callPrepareWompiPaymentRpcMock).toHaveBeenCalledTimes(1)
    expect(result.attemptId).toBe('attempt-1')
  })
})

// Medición GA4 (best-effort) — identidad capturada en el navegador, viaja
// hasta la RPC sin cambiar ninguna otra lógica de precio/stock/reserva.
describe('prepareWompiPayment — identidad GA4', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('gaClientId/gaSessionId presentes: llegan a la RPC como p_ga_client_id/p_ga_session_id', async () => {
    callPrepareWompiPaymentRpcMock.mockResolvedValue({
      attempt_id: 'attempt-1',
      reference: 'PAY-abc123',
      amount_in_cents: 5000000,
      currency: 'COP',
    })

    await prepareWompiPayment({
      buyerInfo: makeBuyerInfo(),
      items: [makeItem()],
      gaClientId: 'client-1',
      gaSessionId: 'session-1',
    })

    expect(callPrepareWompiPaymentRpcMock).toHaveBeenCalledWith(
      expect.objectContaining({ p_ga_client_id: 'client-1', p_ga_session_id: 'session-1' })
    )
  })

  it('sin gaClientId/gaSessionId (captura falló o no llegó a tiempo): la RPC se llama igual, sin esos campos, y el resultado no cambia', async () => {
    callPrepareWompiPaymentRpcMock.mockResolvedValue({
      attempt_id: 'attempt-1',
      reference: 'PAY-abc123',
      amount_in_cents: 5000000,
      currency: 'COP',
    })

    const result = await prepareWompiPayment({ buyerInfo: makeBuyerInfo(), items: [makeItem()] })

    const paramsSent = callPrepareWompiPaymentRpcMock.mock.calls[0][0]
    expect(paramsSent).not.toHaveProperty('p_ga_client_id')
    expect(paramsSent).not.toHaveProperty('p_ga_session_id')
    expect(result.attemptId).toBe('attempt-1')
  })
})
