import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

const { requireAdminMock, updateOrderStatusMock, sendOrderStatusChangeNotificationMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  updateOrderStatusMock: vi.fn(),
  sendOrderStatusChangeNotificationMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/orders_service', () => ({ updateOrderStatus: updateOrderStatusMock }))
vi.mock('@/lib/notifications/order_notifications_service', () => ({
  sendOrderStatusChangeNotification: sendOrderStatusChangeNotificationMock,
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { updateOrderStatusAction } = await import('./admin_orders_actions')

describe('updateOrderStatusAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza si el usuario no es administrador, sin persistir ningún cambio', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await updateOrderStatusAction('order-1', 'confirmed', new FormData())

    expect(result.error).toBeTruthy()
    expect(updateOrderStatusMock).not.toHaveBeenCalled()
  })

  it('rechaza un estado que no existe en ORDER_STATUS_VALUES, sin llamar a updateOrderStatus', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    // @ts-expect-error — estado inválido a propósito, mismo caso que un payload manipulado
    const result = await updateOrderStatusAction('order-1', 'pending', new FormData())

    expect(result.error).toBe('Estado de pedido inválido')
    expect(updateOrderStatusMock).not.toHaveBeenCalled()
  })

  it('estado no notificable (confirmed) -> guarda el estado y nunca intenta enviar correo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    updateOrderStatusMock.mockResolvedValue({ historyId: 'history-1' })

    const result = await updateOrderStatusAction('order-1', 'confirmed', new FormData())

    expect(result).toEqual({})
    expect(sendOrderStatusChangeNotificationMock).not.toHaveBeenCalled()
  })

  it('estado notificable (shipped) con envío de correo exitoso -> sin error ni emailError', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    updateOrderStatusMock.mockResolvedValue({ historyId: 'history-1' })
    sendOrderStatusChangeNotificationMock.mockResolvedValue({ ok: true })

    const formData = new FormData()
    formData.set('trackingNumber', 'TRK-123')
    formData.set('carrierInfo', 'Servientrega')

    const result = await updateOrderStatusAction('order-1', 'shipped', formData)

    expect(result).toEqual({})
  })

  it('el estado ya se guardó cuando el correo falla -> devuelve emailError (NUNCA error), para no dar a entender que nada se guardó', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    updateOrderStatusMock.mockResolvedValue({ historyId: 'history-1' })
    sendOrderStatusChangeNotificationMock.mockResolvedValue({ ok: false, error: 'Proveedor de correo caído' })

    const result = await updateOrderStatusAction('order-1', 'delivered', new FormData())

    expect(result.error).toBeUndefined()
    expect(result.emailError).toContain('Proveedor de correo caído')
    expect(updateOrderStatusMock).toHaveBeenCalledTimes(1)
  })

  it('si updateOrderStatus lanza (ej. transición de estado inválida), nunca intenta notificar', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    updateOrderStatusMock.mockRejectedValue(new AppError('Transición de estado inválida', 'INVALID_TRANSITION'))

    const result = await updateOrderStatusAction('order-1', 'shipped', new FormData())

    expect(result.error).toBeTruthy()
    expect(sendOrderStatusChangeNotificationMock).not.toHaveBeenCalled()
  })
})
