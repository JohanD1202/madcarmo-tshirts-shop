import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WompiTransaction } from './wompi_client'
import type { FinalizeWompiPaymentAttemptResult } from '@/types/database'

const {
  rpcMock,
  singleMock,
  maybeSingleMock,
  selectMock,
  fromMock,
  createAdminClientMock,
  sendOrderCreatedNotificationsMock,
  sendGa4PurchaseEventMock,
  afterMock,
  afterPromises,
} = vi.hoisted(() => {
  const singleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ single: singleMock }))
  const maybeSingleMock = vi.fn<() => Promise<{ data: unknown; error: unknown }>>(async () => ({ data: null, error: null }))
  // Cadena mínima de .from('payment_attempts').select(...).eq(...).maybeSingle()
  // — reutilizada tanto por el diagnóstico de error/stock_conflict como por
  // la lectura de ga_client_id/ga_session_id/checkout_payload del camino
  // aprobado (ver processWompiTransactionUpdate). `selectMock` se expone
  // aparte para poder distinguir en los tests CUÁLES columnas se pidieron.
  const selectMock = vi.fn(() => ({
    eq: vi.fn(() => ({
      maybeSingle: maybeSingleMock,
    })),
  }))
  const fromMock = vi.fn(() => ({ select: selectMock }))

  // after() real (Next.js) exige un ciclo de vida de request activo —
  // ausente en estos tests (llaman processWompiTransactionUpdate como una
  // función suelta). Se mockea para invocar el callback de inmediato y
  // guardar la promesa que devuelve en `afterPromises`, para que los tests
  // puedan esperarla explícitamente (ver flushAfter más abajo) — en
  // producción after() sigue siendo fire-and-forget de verdad, esto es
  // solo para poder observar su efecto de forma determinista en un test.
  const afterPromises: Promise<unknown>[] = []
  const afterMock = vi.fn((fn: () => unknown) => {
    afterPromises.push(Promise.resolve(fn()))
  })

  return {
    rpcMock,
    singleMock,
    maybeSingleMock,
    selectMock,
    fromMock,
    createAdminClientMock: vi.fn(() => ({ rpc: rpcMock, from: fromMock })),
    sendOrderCreatedNotificationsMock: vi.fn(),
    sendGa4PurchaseEventMock: vi.fn(),
    afterMock,
    afterPromises,
  }
})

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))
vi.mock('@/lib/notifications/order_notifications_service', () => ({
  sendOrderCreatedNotifications: sendOrderCreatedNotificationsMock,
}))
vi.mock('@/lib/analytics/ga4_purchase_event', () => ({
  sendGa4PurchaseEvent: sendGa4PurchaseEventMock,
}))
vi.mock('next/server', () => ({ after: afterMock }))

// Espera a que TODOS los callbacks encolados vía after() durante el test
// terminen (éxito o error) y limpia la cola — llamar tras cada
// processWompiTransactionUpdate() que se espere dispare el envío a GA4.
async function flushAfter(): Promise<void> {
  await Promise.allSettled(afterPromises)
  afterPromises.length = 0
}

const { processWompiTransactionUpdate } = await import('./wompi_payment_service')

// Único punto donde un evento/consulta de Wompi se traduce en un cambio de
// estado real (ver cabecera de wompi_payment_service.ts): estos tests
// cubren la parte que finalize_wompi_payment_attempt (Postgres) no puede
// cubrir por sí sola — que el resultado de la RPC se traduzca
// correctamente en "¿mando el correo de confirmación o no?", que es lo que
// evita reenviar notificaciones ante reintentos/eventos duplicados de
// Wompi, y que un error de Postgres se propague en vez de tragarse en
// silencio. También cubren la corrección de diagnóstico ("Wompi aprueba
// pero el pedido no se crea"): que un attempt_status='error'/'stock_conflict'
// consulte payment_attempts.last_error/last_error_detail para dejarlo en
// los logs de la aplicación, sin que eso interfiera con el resultado
// devuelto ni con el envío de notificaciones.
describe('processWompiTransactionUpdate', () => {
  const baseTransaction: WompiTransaction = {
    id: 'wompi-tx-1',
    status: 'APPROVED',
    amount_in_cents: 9500000,
    reference: 'PAY-abc123',
    currency: 'COP',
  }

  afterEach(() => {
    vi.clearAllMocks()
    maybeSingleMock.mockResolvedValue({ data: null, error: null })
    afterPromises.length = 0
  })

  it('usa el cliente admin (service_role) para llamar finalize_wompi_payment_attempt con los datos de la transacción', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)

    expect(createAdminClientMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('finalize_wompi_payment_attempt', {
      p_reference: baseTransaction.reference,
      p_wompi_transaction_id: baseTransaction.id,
      p_wompi_status: baseTransaction.status,
      p_wompi_amount_in_cents: baseTransaction.amount_in_cents,
      p_wompi_currency: baseTransaction.currency,
      p_wompi_payload: baseTransaction,
    })
  })

  it('envía la notificación de pedido creado cuando el pago recién quedó aprobado', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)

    expect(sendOrderCreatedNotificationsMock).toHaveBeenCalledWith('order-1')
  })

  it('NO reenvía la notificación si el intento ya se había procesado antes (idempotencia ante reintento/evento duplicado de Wompi)', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: true, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)

    expect(sendOrderCreatedNotificationsMock).not.toHaveBeenCalled()
  })

  it('camino aprobado: SÍ consulta payment_attempts (para leer la identidad GA4), pero NUNCA con las columnas del diagnóstico de error', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(selectMock).not.toHaveBeenCalledWith(expect.stringContaining('last_error'))
  })

  it('NO envía notificación si el pago fue rechazado', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'declined' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    const result = await processWompiTransactionUpdate({ ...baseTransaction, status: 'DECLINED' })

    expect(sendOrderCreatedNotificationsMock).not.toHaveBeenCalled()
    expect(result.attempt_status).toBe('declined')
  })

  it('propaga el error si la RPC de Postgres falla, en vez de tragárselo en silencio', async () => {
    singleMock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await expect(processWompiTransactionUpdate(baseTransaction)).rejects.toThrow(/boom/)
    expect(sendOrderCreatedNotificationsMock).not.toHaveBeenCalled()
  })

  it('no deja que un error al enviar el correo de confirmación haga parecer que el pago no se procesó', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    sendOrderCreatedNotificationsMock.mockRejectedValue(new Error('resend caído'))

    const result = await processWompiTransactionUpdate(baseTransaction)

    expect(result.attempt_status).toBe('approved')
    expect(result.order_id).toBe('order-1')
  })

  // Corrección "Wompi aprueba pero el pedido no se crea" — diagnóstico.
  it("attempt_status='error': consulta payment_attempts.last_error/last_error_detail para el diagnóstico, sin alterar el resultado devuelto", async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'error' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({
      data: { last_error: '[23514] new row violates check constraint', last_error_detail: { context: 'PL/pgSQL function...' } },
      error: null,
    })

    const result = await processWompiTransactionUpdate(baseTransaction)

    expect(fromMock).toHaveBeenCalledWith('payment_attempts')
    expect(result.attempt_status).toBe('error')
    expect(sendOrderCreatedNotificationsMock).not.toHaveBeenCalled()
  })

  it("attempt_status='stock_conflict': también consulta el diagnóstico (reserva expirada/liberada antes de un APPROVED tardío)", async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'stock_conflict' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    const result = await processWompiTransactionUpdate(baseTransaction)

    expect(fromMock).toHaveBeenCalledWith('payment_attempts')
    expect(result.attempt_status).toBe('stock_conflict')
  })

  it('si la consulta de diagnóstico en sí falla, no rompe el resultado ya obtenido de finalize_wompi_payment_attempt', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'error' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({ data: null, error: { message: 'no se pudo leer payment_attempts' } })

    const result = await processWompiTransactionUpdate(baseTransaction)

    expect(result.attempt_status).toBe('error')
  })
})

// Medición GA4 (Measurement Protocol) — `purchase`. Único punto permitido:
// el mismo guard que ya decide si se reenvía el correo de confirmación
// (aprobado + primera vez + order_id). Todo esto corre dentro de after()
// (mockeado arriba para poder esperarlo con flushAfter) — nunca puede
// afectar el resultado ya devuelto por finalize_wompi_payment_attempt.
describe('processWompiTransactionUpdate — evento purchase (GA4)', () => {
  const baseTransaction: WompiTransaction = {
    id: 'wompi-tx-1',
    status: 'APPROVED',
    amount_in_cents: 9500000,
    reference: 'PAY-abc123',
    currency: 'COP',
  }

  const checkoutPayload = { total: 95000, items: [] }

  afterEach(() => {
    vi.clearAllMocks()
    maybeSingleMock.mockResolvedValue({ data: null, error: null })
    afterPromises.length = 0
  })

  it('APPROVED nuevo (primera vez, con order_id): envía purchase con la identidad leída de payment_attempts', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({
      data: { ga_client_id: 'client-1', ga_session_id: 'session-1', checkout_payload: checkoutPayload },
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(afterMock).toHaveBeenCalledTimes(1)
    expect(selectMock).toHaveBeenCalledWith('ga_client_id, ga_session_id, checkout_payload')
    expect(sendGa4PurchaseEventMock).toHaveBeenCalledWith({
      orderReference: 'ORD-000001',
      clientId: 'client-1',
      sessionId: 'session-1',
      checkoutPayload,
    })
  })

  it('APPROVED ya procesado (already_processed:true): NUNCA programa un segundo purchase', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: true, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(afterMock).not.toHaveBeenCalled()
    expect(sendGa4PurchaseEventMock).not.toHaveBeenCalled()
  })

  it('DECLINED: nunca programa purchase', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'declined' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate({ ...baseTransaction, status: 'DECLINED' })
    await flushAfter()

    expect(afterMock).not.toHaveBeenCalled()
    expect(sendGa4PurchaseEventMock).not.toHaveBeenCalled()
  })

  it('PENDING: nunca programa purchase', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'pending' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate({ ...baseTransaction, status: 'PENDING' })
    await flushAfter()

    expect(afterMock).not.toHaveBeenCalled()
    expect(sendGa4PurchaseEventMock).not.toHaveBeenCalled()
  })

  it('ERROR/stock_conflict: tampoco programan purchase (nunca hubo order_id)', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: null, order_reference: null, already_processed: false, attempt_status: 'stock_conflict' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(afterMock).not.toHaveBeenCalled()
    expect(sendGa4PurchaseEventMock).not.toHaveBeenCalled()
  })

  it('no se encuentra la fila de payment_attempts al leer la identidad: se loguea y no se llama a sendGa4PurchaseEvent, sin lanzar', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({ data: null, error: null })

    const result = await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(result.attempt_status).toBe('approved') // el resultado real no se ve afectado
    expect(sendGa4PurchaseEventMock).not.toHaveBeenCalled()
  })

  it('sendGa4PurchaseEvent lanza (fallo de red/timeout de Measurement Protocol): se captura, el pedido sigue confirmado', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({
      data: { ga_client_id: null, ga_session_id: null, checkout_payload: checkoutPayload },
      error: null,
    })
    sendGa4PurchaseEventMock.mockRejectedValue(new Error('GA4 caído'))

    const result = await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(result.attempt_status).toBe('approved')
    expect(result.order_id).toBe('order-1')
  })

  it('after() en sí lanza (invocado fuera de un ciclo de vida de request): se captura, el resultado ya calculado no se ve afectado', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    afterMock.mockImplementationOnce(() => {
      throw new Error('`after` was called outside a request scope')
    })

    const result = await processWompiTransactionUpdate(baseTransaction)

    expect(result.attempt_status).toBe('approved')
    expect(result.order_id).toBe('order-1')
  })

  it('falta GA4_MP_API_SECRET u otro fallo de configuración: no impide que el pedido quede aprobado (el fallo real vive dentro de sendGa4PurchaseEvent, ya probado en ga4_measurement_protocol_client.test.ts)', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })
    maybeSingleMock.mockResolvedValue({
      data: { ga_client_id: null, ga_session_id: null, checkout_payload: checkoutPayload },
      error: null,
    })
    sendGa4PurchaseEventMock.mockResolvedValue(undefined) // simula el no-op interno cuando falta el secret

    const result = await processWompiTransactionUpdate(baseTransaction)
    await flushAfter()

    expect(result.attempt_status).toBe('approved')
    expect(sendOrderCreatedNotificationsMock).toHaveBeenCalledWith('order-1')
  })
})
