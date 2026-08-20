import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WompiTransaction } from './wompi_client'
import type { FinalizeWompiPaymentAttemptResult } from '@/types/database'

const { rpcMock, singleMock, maybeSingleMock, fromMock, createAdminClientMock, sendOrderCreatedNotificationsMock } = vi.hoisted(() => {
  const singleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ single: singleMock }))
  const maybeSingleMock = vi.fn<() => Promise<{ data: unknown; error: unknown }>>(async () => ({ data: null, error: null }))
  // Cadena mínima de .from('payment_attempts').select(...).eq(...).maybeSingle()
  // (ver diagnóstico agregado en processWompiTransactionUpdate para
  // attempt_status='error'|'stock_conflict').
  const fromMock = vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        maybeSingle: maybeSingleMock,
      })),
    })),
  }))
  return {
    rpcMock,
    singleMock,
    maybeSingleMock,
    fromMock,
    createAdminClientMock: vi.fn(() => ({ rpc: rpcMock, from: fromMock })),
    sendOrderCreatedNotificationsMock: vi.fn(),
  }
})

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))
vi.mock('@/lib/notifications/order_notifications_service', () => ({
  sendOrderCreatedNotifications: sendOrderCreatedNotificationsMock,
}))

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

  it('camino aprobado NO consulta el diagnóstico de error (sin necesidad, nada falló)', async () => {
    singleMock.mockResolvedValue({
      data: { order_id: 'order-1', order_reference: 'ORD-000001', already_processed: false, attempt_status: 'approved' } satisfies FinalizeWompiPaymentAttemptResult,
      error: null,
    })

    await processWompiTransactionUpdate(baseTransaction)

    expect(fromMock).not.toHaveBeenCalled()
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
