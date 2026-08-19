import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WompiTransaction } from '@/lib/payments/wompi_client'

const { rpcResultMock, maybeSingleMock, rpcMock, createClientMock, fetchWompiTransactionMock, processWompiTransactionUpdateMock } = vi.hoisted(() => {
  const maybeSingleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }))
  return {
    rpcResultMock: maybeSingleMock,
    maybeSingleMock,
    rpcMock,
    createClientMock: vi.fn(async () => ({ rpc: rpcMock })),
    fetchWompiTransactionMock: vi.fn(),
    processWompiTransactionUpdateMock: vi.fn(),
  }
})

vi.mock('@/lib/supabase/server', () => ({ createClient: createClientMock }))
vi.mock('@/lib/payments/wompi_client', () => ({
  buildWompiCheckoutUrl: vi.fn(),
  fetchWompiTransaction: fetchWompiTransactionMock,
}))
vi.mock('@/lib/payments/wompi_payment_service', () => ({
  processWompiTransactionUpdate: processWompiTransactionUpdateMock,
}))

const { getWompiReturnStatusAction } = await import('./wompi_payment_actions')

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

  it('devuelve null si la referencia no existe', async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null })

    const result = await getWompiReturnStatusAction('PAY-no-existe')

    expect(result).toBeNull()
  })
})
