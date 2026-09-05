import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WompiTransaction } from '@/lib/payments/wompi_client'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import type { CartItem } from '@/types/cart'

const {
  maybeSingleMock,
  createClientMock,
  fetchWompiTransactionMock,
  processWompiTransactionUpdateMock,
  buildWompiCheckoutUrlMock,
  prepareWompiPaymentMock,
  getServerCartMock,
  withIpRateLimitMock,
  checkRateLimitMock,
} = vi.hoisted(() => {
  const maybeSingleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }))
  return {
    maybeSingleMock,
    rpcMock,
    createClientMock: vi.fn(async () => ({ rpc: rpcMock })),
    fetchWompiTransactionMock: vi.fn(),
    processWompiTransactionUpdateMock: vi.fn(),
    buildWompiCheckoutUrlMock: vi.fn(),
    prepareWompiPaymentMock: vi.fn(),
    getServerCartMock: vi.fn(),
    withIpRateLimitMock: vi.fn(),
    checkRateLimitMock: vi.fn(),
  }
})

vi.mock('@/lib/supabase/server', () => ({ createClient: createClientMock }))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))
vi.mock('@/lib/payments/wompi_client', () => ({
  buildWompiCheckoutUrl: buildWompiCheckoutUrlMock,
  fetchWompiTransaction: fetchWompiTransactionMock,
}))
vi.mock('@/lib/payments/wompi_payment_service', () => ({
  processWompiTransactionUpdate: processWompiTransactionUpdateMock,
}))
vi.mock('@/lib/checkout/checkout_order', () => ({
  prepareWompiPayment: prepareWompiPaymentMock,
}))
// Fase 2: las líneas del pedido salen del carrito server-side, no del cliente.
vi.mock('@/lib/cart/cart_service', () => ({
  getServerCart: getServerCartMock,
}))

const { getWompiReturnStatusAction, startWompiPaymentAction } = await import('./wompi_payment_actions')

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

function makeItem(): CartItem {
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
  }
}

// startWompiPaymentAction es el ÚNICO punto de entrada real del checkout
// hacia Wompi (llamado por PaymentMethodStep): compone prepareWompiPayment
// (ya cubierto en checkout_order.test.ts) + buildWompiCheckoutUrl (ya
// cubierto en wompi_client.test.ts) — acá se prueba solo lo que es propio
// de esta acción: que arma la URL de retorno con la referencia, y que un
// fallo de prepareWompiPayment (carrito vacío, sin stock, RPC caída) nunca
// se propaga como excepción cruzando el límite server/client, sino como
// { ok: false, error }.
describe('startWompiPaymentAction', () => {
  beforeEach(() => {
    // Por defecto el rate limit permite (Fase 1 · H3). Un test lo bloquea.
    withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
    checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('camino feliz: toma las líneas del carrito SERVER-SIDE, arma la URL de retorno y devuelve { ok: true, checkoutUrl }', async () => {
    getServerCartMock.mockResolvedValue([makeItem()])
    prepareWompiPaymentMock.mockResolvedValue({
      attemptId: 'attempt-1',
      reference: 'PAY-abc123',
      amountInCents: 5000000,
      currency: 'COP',
    })
    buildWompiCheckoutUrlMock.mockReturnValue('https://checkout.wompi.co/p/abc')

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(result).toEqual({ ok: true, checkoutUrl: 'https://checkout.wompi.co/p/abc' })
    // prepareWompiPayment recibe EXACTAMENTE lo que devolvió getServerCart,
    // nunca algo pasado por el cliente.
    expect(prepareWompiPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ items: [makeItem()] })
    )
    expect(buildWompiCheckoutUrlMock).toHaveBeenCalledWith(
      expect.objectContaining({
        reference: 'PAY-abc123',
        amountInCents: 5000000,
        currency: 'COP',
        redirectUrl: expect.stringContaining('ref=PAY-abc123'),
      })
    )
  })

  it('carrito server-side vacío: devuelve { ok: false } sin llamar a prepareWompiPayment', async () => {
    getServerCartMock.mockResolvedValue([])

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(result.ok).toBe(false)
    expect(prepareWompiPaymentMock).not.toHaveBeenCalled()
    expect(buildWompiCheckoutUrlMock).not.toHaveBeenCalled()
  })

  it('si prepareWompiPayment falla (ej. sin stock, RPC caída), devuelve { ok: false, error } en vez de lanzar', async () => {
    getServerCartMock.mockResolvedValue([makeItem()])
    prepareWompiPaymentMock.mockRejectedValue(new Error('No hay suficiente stock para completar tu pedido.'))

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(result).toEqual({ ok: false, error: 'No hay suficiente stock para completar tu pedido.' })
    expect(buildWompiCheckoutUrlMock).not.toHaveBeenCalled()
  })

  it('rate limit por IP superado (Fase 1 · H3): { ok: false, error } sin reservar stock', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })
    getServerCartMock.mockResolvedValue([makeItem()])

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(result.ok).toBe(false)
    expect('error' in result && result.error).toContain('Demasiados intentos de pago')
    // NUNCA se llega a tocar el carrito ni prepare_wompi_payment (que reserva stock).
    expect(getServerCartMock).not.toHaveBeenCalled()
    expect(prepareWompiPaymentMock).not.toHaveBeenCalled()
  })

  it('rate limit por email superado: también bloquea', async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })
    getServerCartMock.mockResolvedValue([makeItem()])

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(result.ok).toBe(false)
    expect(prepareWompiPaymentMock).not.toHaveBeenCalled()
  })

  // Medición GA4 (best-effort): la identidad capturada en el navegador se
  // reenvía tal cual a prepareWompiPayment — nunca cambia si el pago se
  // puede iniciar.
  it('gaIdentity presente: se reenvía a prepareWompiPayment como gaClientId/gaSessionId', async () => {
    getServerCartMock.mockResolvedValue([makeItem()])
    prepareWompiPaymentMock.mockResolvedValue({
      attemptId: 'attempt-1',
      reference: 'PAY-abc123',
      amountInCents: 5000000,
      currency: 'COP',
    })
    buildWompiCheckoutUrlMock.mockReturnValue('https://checkout.wompi.co/p/abc')

    await startWompiPaymentAction(makeBuyerInfo(), null, { clientId: 'client-1', sessionId: 'session-1' })

    expect(prepareWompiPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ gaClientId: 'client-1', gaSessionId: 'session-1' })
    )
  })

  it('gaIdentity ausente/null (captura falló): se reenvía null en ambos campos, el pago se inicia igual', async () => {
    getServerCartMock.mockResolvedValue([makeItem()])
    prepareWompiPaymentMock.mockResolvedValue({
      attemptId: 'attempt-1',
      reference: 'PAY-abc123',
      amountInCents: 5000000,
      currency: 'COP',
    })
    buildWompiCheckoutUrlMock.mockReturnValue('https://checkout.wompi.co/p/abc')

    const result = await startWompiPaymentAction(makeBuyerInfo())

    expect(prepareWompiPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ gaClientId: null, gaSessionId: null })
    )
    expect(result).toEqual({ ok: true, checkoutUrl: 'https://checkout.wompi.co/p/abc' })
  })
})

// getWompiReturnStatusAction es la única puerta por la que la página de
// retorno (pública, sin sesión requerida) puede disparar la finalización
// de un pago. Estos tests cubren justo la guarda que evita que alguien
// manipule el `id` de transacción en la URL de retorno para confirmar un
// pedido ajeno o inventado — ver comentario en wompi_payment_actions.ts.
describe('getWompiReturnStatusAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('devuelve el estado guardado sin consultar Wompi si el intento ya no está pending', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'approved', order_reference: 'ORD-000001' }, error: null })

    const result = await getWompiReturnStatusAction('PAY-abc123', 'wompi-tx-1')

    expect(result).toEqual({ status: 'approved', order_reference: 'ORD-000001' })
    expect(fetchWompiTransactionMock).not.toHaveBeenCalled()
    expect(processWompiTransactionUpdateMock).not.toHaveBeenCalled()
  })

  it('devuelve el estado guardado sin procesar nada si no llega transaction id', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'pending', order_reference: null }, error: null })

    const result = await getWompiReturnStatusAction('PAY-abc123', undefined)

    expect(result).toEqual({ status: 'pending', order_reference: null })
    expect(fetchWompiTransactionMock).not.toHaveBeenCalled()
  })

  it('ignora un transaction id manipulado que no corresponde a esta referencia (no procesa ni confirma un pedido ajeno)', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'pending', order_reference: null }, error: null })
    const foreignTransaction: WompiTransaction = {
      id: 'wompi-tx-ajena',
      status: 'APPROVED',
      amount_in_cents: 9500000,
      reference: 'PAY-otra-referencia',
      currency: 'COP',
    }
    fetchWompiTransactionMock.mockResolvedValue(foreignTransaction)

    const result = await getWompiReturnStatusAction('PAY-abc123', 'wompi-tx-ajena')

    expect(processWompiTransactionUpdateMock).not.toHaveBeenCalled()
    expect(result).toEqual({ status: 'pending', order_reference: null })
  })

  it('verifica en vivo contra Wompi y finaliza el intento cuando el transaction id sí corresponde a la referencia', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'pending', order_reference: null }, error: null })
    const transaction: WompiTransaction = {
      id: 'wompi-tx-1',
      status: 'APPROVED',
      amount_in_cents: 9500000,
      reference: 'PAY-abc123',
      currency: 'COP',
    }
    fetchWompiTransactionMock.mockResolvedValue(transaction)
    processWompiTransactionUpdateMock.mockResolvedValue({
      order_id: 'order-1',
      order_reference: 'ORD-000001',
      already_processed: false,
      attempt_status: 'approved',
    })

    const result = await getWompiReturnStatusAction('PAY-abc123', 'wompi-tx-1')

    expect(processWompiTransactionUpdateMock).toHaveBeenCalledWith(transaction)
    expect(result).toEqual({ status: 'approved', order_reference: 'ORD-000001' })
  })

  it('si Wompi no devuelve la transacción (id inexistente/manipulado), no procesa nada', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'pending', order_reference: null }, error: null })
    fetchWompiTransactionMock.mockResolvedValue(null)

    const result = await getWompiReturnStatusAction('PAY-abc123', 'id-inventado')

    expect(processWompiTransactionUpdateMock).not.toHaveBeenCalled()
    expect(result).toEqual({ status: 'pending', order_reference: null })
  })

  // Corrección "Wompi aprueba pero el pedido no se crea" (sección 3 de la
  // especificación): 'error' es el único estado no terminal de verdad —
  // ver finalize_wompi_payment_attempt, que ya no lo trata como terminal.
  // Sin este reintento acá, un fallo interno server-side nunca se
  // recuperaba solo (ni el webhook reintentaba porque ya había respondido
  // 200, ni esta página porque exigía 'pending' exacto).
  it('reintenta contra Wompi cuando el intento quedó en error (no solo pending) — recuperación tras un fallo interno', async () => {
    maybeSingleMock.mockResolvedValue({ data: { status: 'error', order_reference: null }, error: null })
    const transaction: WompiTransaction = {
      id: 'wompi-tx-1',
      status: 'APPROVED',
      amount_in_cents: 9500000,
      reference: 'PAY-abc123',
      currency: 'COP',
    }
    fetchWompiTransactionMock.mockResolvedValue(transaction)
    processWompiTransactionUpdateMock.mockResolvedValue({
      order_id: 'order-1',
      order_reference: 'ORD-000001',
      already_processed: false,
      attempt_status: 'approved',
    })

    const result = await getWompiReturnStatusAction('PAY-abc123', 'wompi-tx-1')

    expect(processWompiTransactionUpdateMock).toHaveBeenCalledWith(transaction)
    expect(result).toEqual({ status: 'approved', order_reference: 'ORD-000001' })
  })

  it.each(['declined', 'voided', 'stock_conflict'])(
    'NO reintenta si el intento quedó en %s (son decisiones terminales reales, a diferencia de error)',
    async (terminalStatus) => {
      maybeSingleMock.mockResolvedValue({ data: { status: terminalStatus, order_reference: null }, error: null })

      const result = await getWompiReturnStatusAction('PAY-abc123', 'wompi-tx-1')

      expect(fetchWompiTransactionMock).not.toHaveBeenCalled()
      expect(processWompiTransactionUpdateMock).not.toHaveBeenCalled()
      expect(result).toEqual({ status: terminalStatus, order_reference: null })
    }
  )

  it('devuelve null si la referencia no existe', async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null })

    const result = await getWompiReturnStatusAction('PAY-no-existe')

    expect(result).toBeNull()
  })
})
