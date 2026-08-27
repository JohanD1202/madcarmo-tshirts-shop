import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// changeUserRoleAction: único camino server-side para cambiar profiles.role
// desde Admin -> Clientes. Llama a requireAdmin() ANTES de nada, valida el
// usuario objetivo, y delega el cambio real en la RPC admin_set_user_role
// (SECURITY DEFINER, EXECUTE solo service_role — ver
// 20260922000000_admin_customers_role_management.sql) vía createAdminClient().
// Nunca actualiza profiles.role directamente ni confía en el rol que envíe
// el frontend. `@/lib/supabase/admin` y requireAdmin se mockean en el límite.
const { requireAdminMock, rpcMock, createAdminClientMock, revalidatePathMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  rpcMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))
vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { changeUserRoleAction } = await import('./admin_customers_actions')

const ACTOR_ID = '11111111-1111-4111-8111-111111111111'
const TARGET_ID = '22222222-2222-4222-8222-222222222222'

function mockRpcStatus(status: string, newRole: string | null = null) {
  rpcMock.mockResolvedValue({ data: [{ status, new_role: newRole }], error: null })
  createAdminClientMock.mockReturnValue({ rpc: rpcMock })
}

beforeEach(() => {
  requireAdminMock.mockResolvedValue({ id: ACTOR_ID })
  createAdminClientMock.mockReturnValue({ rpc: rpcMock })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('changeUserRoleAction', () => {
  it('Cliente -> Admin: llama a admin_set_user_role con los params correctos, revalida y devuelve el rol nuevo', async () => {
    mockRpcStatus('updated', 'admin')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(requireAdminMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('admin_set_user_role', {
      p_actor_id: ACTOR_ID,
      p_target_id: TARGET_ID,
      p_new_role: 'admin',
    })
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/clientes')
    expect(result).toEqual({ role: 'admin' })
  })

  it('Admin -> Cliente (otro usuario): funciona y devuelve el rol nuevo', async () => {
    mockRpcStatus('updated', 'customer')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'customer' })

    expect(rpcMock).toHaveBeenCalledWith('admin_set_user_role', {
      p_actor_id: ACTOR_ID,
      p_target_id: TARGET_ID,
      p_new_role: 'customer',
    })
    expect(result).toEqual({ role: 'customer' })
  })

  it('la llamada a la RPC SOLO manda actor/target/rol — ningún otro campo (email, teléfono, newsletter, etc.)', async () => {
    mockRpcStatus('updated', 'admin')

    await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    const [, params] = rpcMock.mock.calls[0]
    expect(Object.keys(params).sort()).toEqual(['p_actor_id', 'p_new_role', 'p_target_id'])
  })

  it('un usuario que no es admin no puede ejecutar la acción (requireAdmin lanza) y nunca se llega a la RPC', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(result.error).toBe('No autorizado')
    expect(createAdminClientMock).not.toHaveBeenCalled()
    expect(rpcMock).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('usuario objetivo inexistente (RPC -> not_found) -> mensaje claro, sin revalidar', async () => {
    mockRpcStatus('not_found')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(result).toEqual({ error: 'El usuario ya no existe.' })
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('la RPC revalida el actor: si p_actor_id no es admin (status unauthorized) -> error y NINGÚN rol cambia', async () => {
    // Aunque requireAdmin() haya pasado en la Server Action, la RPC vuelve
    // a comprobar contra profiles que p_actor_id sea admin AHORA. Si no lo
    // es, responde 'unauthorized' y no ejecuta ningún UPDATE.
    mockRpcStatus('unauthorized')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(rpcMock).toHaveBeenCalledWith('admin_set_user_role', {
      p_actor_id: ACTOR_ID,
      p_target_id: TARGET_ID,
      p_new_role: 'admin',
    })
    expect(result).toEqual({ error: 'No autorizado para cambiar roles.' })
    expect(result.role).toBeUndefined()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('id de usuario que no es un UUID -> se rechaza sin tocar la base', async () => {
    const result = await changeUserRoleAction({ userId: 'no-es-uuid', nextRole: 'admin' })

    expect(result).toEqual({ error: 'Usuario inválido.' })
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('rol destino inválido -> se rechaza sin tocar la base', async () => {
    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'superadmin' as unknown as 'admin' })

    expect(result).toEqual({ error: 'Rol inválido.' })
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('auto-degradación: un admin no puede cambiarse a sí mismo a Cliente (corta antes de la RPC)', async () => {
    const result = await changeUserRoleAction({ userId: ACTOR_ID, nextRole: 'customer' })

    expect(result.error).toMatch(/no puedes quitarte tus propios privilegios/i)
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('auto-degradación defendida también en la RPC (status self_demotion) -> mensaje de seguridad', async () => {
    mockRpcStatus('self_demotion', 'admin')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'customer' })

    expect(result.error).toMatch(/no puedes quitarte tus propios privilegios/i)
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('último admin (RPC -> last_admin) -> se bloquea con el mensaje exacto y no revalida', async () => {
    mockRpcStatus('last_admin', 'admin')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'customer' })

    expect(result).toEqual({
      error:
        'No puedes cambiar este usuario a Cliente porque es el último administrador del sistema. Debe existir al menos un administrador.',
    })
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('RPC idempotente (status noop) -> se trata como éxito y revalida', async () => {
    mockRpcStatus('noop', 'admin')

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(result).toEqual({ role: 'admin' })
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/clientes')
  })

  it('error real de la RPC -> se devuelve como error, nunca un éxito silencioso', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } })
    createAdminClientMock.mockReturnValue({ rpc: rpcMock })

    const result = await changeUserRoleAction({ userId: TARGET_ID, nextRole: 'admin' })

    expect(result.error).toBeTruthy()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})
