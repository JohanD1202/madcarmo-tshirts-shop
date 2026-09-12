import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WompiCheckoutPayload } from '@/types/database'

const { sendGa4MeasurementEventMock } = vi.hoisted(() => ({ sendGa4MeasurementEventMock: vi.fn() }))

vi.mock('./ga4_measurement_protocol_client', () => ({
  sendGa4MeasurementEvent: sendGa4MeasurementEventMock,
}))

const { sendGa4PurchaseEvent } = await import('./ga4_purchase_event')

function checkoutPayload(overrides: Partial<WompiCheckoutPayload> = {}): WompiCheckoutPayload {
  return {
    recipient_name: 'Ana Gómez',
    recipient_document_type: 'CC',
    recipient_document_number: '123456789',
    shipping_department: 'Antioquia',
    shipping_city: 'Medellín',
    shipping_address: 'Calle falsa 123',
    shipping_neighborhood: 'El Poblado',
    shipping_complement: null,
    shipping_notes: null,
    shipping_phone: '3001234567',
    customer_name: 'Ana Gómez',
    customer_email: 'ana@example.com',
    customer_document: '123456789',
    customer_phone: '3001234567',
    subtotal: 59900,
    discount: 0,
    newsletter_discount: 0,
    newsletter_discount_percentage: null,
    discount_code_id: null,
    discount_code: null,
    discount_code_percentage: null,
    discount_code_amount: 0,
    shipping_cost: 20000,
    total: 79900,
    items: [
      {
        variant_id: 'variant-uuid-1',
        product_id: 'product-uuid-1',
        product_type: 'tshirt',
        quantity: 1,
        unit_price: 59900,
        product_name: 'Camiseta X',
        color: 'Negro',
        size: 'M',
        image_url: '/x.png',
        product_reference: 'MDC-0001',
      },
    ],
    ...overrides,
  }
}

describe('sendGa4PurchaseEvent', () => {
  beforeEach(() => {
    sendGa4MeasurementEventMock.mockClear()
  })

  it('usa order.reference como transaction_id, COP como currency y el total del snapshot como value', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-000123',
      clientId: 'client-1',
      sessionId: 'session-1',
      checkoutPayload: checkoutPayload(),
    })

    const sentPayload = sendGa4MeasurementEventMock.mock.calls[0][0]
    const params = sentPayload.events[0].params
    expect(sentPayload.events[0].name).toBe('purchase')
    expect(params.transaction_id).toBe('ORD-000123')
    expect(params.currency).toBe('COP')
    expect(params.value).toBe(79900)
    expect(params.shipping).toBe(20000)
  })

  it('item_id es la referencia comercial (product_reference), NUNCA variant_id/product_id', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-000123',
      clientId: 'client-1',
      sessionId: null,
      checkoutPayload: checkoutPayload(),
    })

    const params = sendGa4MeasurementEventMock.mock.calls[0][0].events[0].params
    expect(params.items[0].item_id).toBe('MDC-0001')
    expect(params.items[0].item_id).not.toBe('variant-uuid-1')
    expect(params.items[0].item_id).not.toBe('product-uuid-1')
    expect(params.items[0].item_variant).toBe('Negro / M')
  })

  it('con clientId capturado: se usa tal cual', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: 'real-client-id',
      sessionId: null,
      checkoutPayload: checkoutPayload(),
    })

    expect(sendGa4MeasurementEventMock.mock.calls[0][0].client_id).toBe('real-client-id')
  })

  it('sin clientId (null) = sin consentimiento de analítica: NO se envía el evento a GA4', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: null,
      sessionId: null,
      checkoutPayload: checkoutPayload(),
    })

    expect(sendGa4MeasurementEventMock).not.toHaveBeenCalled()
  })

  it('sin clientId pero con sessionId capturado: tampoco se envía (client_id es obligatorio)', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: null,
      sessionId: 'session-xyz',
      checkoutPayload: checkoutPayload(),
    })

    expect(sendGa4MeasurementEventMock).not.toHaveBeenCalled()
  })

  it('con sessionId: incluye session_id + engagement_time_msec en params', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: 'client-1',
      sessionId: 'session-xyz',
      checkoutPayload: checkoutPayload(),
    })

    const params = sendGa4MeasurementEventMock.mock.calls[0][0].events[0].params
    expect(params.session_id).toBe('session-xyz')
    expect(params.engagement_time_msec).toBe(1)
  })

  it('sin sessionId: NUNCA se inventa uno — el campo queda ausente del payload', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: 'client-1',
      sessionId: null,
      checkoutPayload: checkoutPayload(),
    })

    const params = sendGa4MeasurementEventMock.mock.calls[0][0].events[0].params
    expect(params).not.toHaveProperty('session_id')
    expect(params).not.toHaveProperty('engagement_time_msec')
  })

  it('el payload NUNCA incluye datos identificables del comprador (email/nombre/teléfono/documento/dirección)', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: 'client-1',
      sessionId: 'session-1',
      checkoutPayload: checkoutPayload(),
    })

    const serialized = JSON.stringify(sendGa4MeasurementEventMock.mock.calls[0][0])
    expect(serialized).not.toContain('ana@example.com')
    expect(serialized).not.toContain('Ana Gómez')
    expect(serialized).not.toContain('3001234567')
    expect(serialized).not.toContain('123456789')
    expect(serialized).not.toContain('Calle falsa 123')
  })

  it('múltiples items del pedido: todos se mapean, en el mismo orden', async () => {
    await sendGa4PurchaseEvent({
      orderReference: 'ORD-1',
      clientId: 'client-1',
      sessionId: null,
      checkoutPayload: checkoutPayload({
        items: [
          ...checkoutPayload().items,
          {
            variant_id: 'variant-uuid-2',
            product_id: 'product-uuid-2',
            product_type: 'cap',
            quantity: 2,
            unit_price: 39900,
            product_name: 'Gorra Negra',
            color: 'Negro',
            size: 'U',
            image_url: '/y.png',
            product_reference: 'MDCG-0001',
          },
        ],
      }),
    })

    const params = sendGa4MeasurementEventMock.mock.calls[0][0].events[0].params
    expect(params.items).toHaveLength(2)
    expect(params.items[1]).toEqual({
      item_id: 'MDCG-0001',
      item_name: 'Gorra Negra',
      item_category: 'cap',
      item_variant: 'Negro / U',
      price: 39900,
      quantity: 2,
    })
  })
})
