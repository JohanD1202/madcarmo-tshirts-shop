import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WompiTransaction } from './wompi_client'
import type { FinalizeWompiPaymentAttemptResult } from '@/types/database'

const { rpcMock, singleMock, createAdminClientMock, sendOrderCreatedNotificationsMock } = vi.hoisted(() => {
  const singleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ single: singleMock }))
  return {
    rpcMock,
    singleMock,
    createAdminClientMock: vi.fn(() => ({ rpc: rpcMock })),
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
// silencio.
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
})
