'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleError } from '@/lib/errors/app_error'
import { errorMessage } from './action_state'
import { USER_ROLES, type UserRole } from '@/lib/constants/user_roles'

// Cambio de rol desde Admin -> Clientes (columna "Rol" interactiva).
//
// Seguridad (requisitos 7-9): el cambio ocurre EXCLUSIVAMENTE acá, en el
// servidor:
//   Frontend -> changeUserRoleAction -> requireAdmin() -> validación del
//   objetivo -> createAdminClient() -> RPC admin_set_user_role -> UPDATE
//   profiles.role -> revalidatePath('/admin/clientes').
//
// - requireAdmin() corre ANTES de tocar nada (una Server Action es
//   alcanzable por POST directo sin pasar por proxy.ts).
// - Nunca se confía en el `role` actual que envíe el frontend: la RPC
//   admin_set_user_role lo relee de profiles y decide.
// - profiles tiene el trigger prevent_role_escalation, que bloquea el
//   UPDATE incluso con la service_role key; la RPC (SECURITY DEFINER,
//   EXECUTE solo service_role) es la única que lo autoriza, y solo para su
//   propia transacción (GUC madcarmo.role_change). La service_role key
//   jamás llega al navegador.
// - La RPC valida de nuevo TODO (que p_actor_id sea AHORA un profile con
//   role = 'admin', rol destino válido, usuario objetivo existe, no-op, no
//   auto-degradación, no degradar al último admin) — defensa en profundidad
//   aunque acá ya se valide con requireAdmin(). Si el actor no es admin, la
//   RPC devuelve 'unauthorized' y no cambia ningún rol.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SELF_DEMOTION_MESSAGE =
  'Por seguridad, no puedes quitarte tus propios privilegios administrativos desde esta sección.'
const LAST_ADMIN_MESSAGE =
  'No puedes cambiar este usuario a Cliente porque es el último administrador del sistema. Debe existir al menos un administrador.'

export type ChangeUserRoleInput = {
  userId: string
  nextRole: UserRole
}

export type ChangeUserRoleResult = {
  role?: UserRole
  error?: string
}

type AdminSetUserRoleRow = { status: string; new_role: UserRole | null }

export async function changeUserRoleAction(input: ChangeUserRoleInput): Promise<ChangeUserRoleResult> {
  try {
    const actor = await requireAdmin()

    const userId = typeof input?.userId === 'string' ? input.userId.trim() : ''
    const nextRole = input?.nextRole

    if (!UUID_RE.test(userId)) {
      return { error: 'Usuario inválido.' }
    }
    if (!USER_ROLES.includes(nextRole)) {
      return { error: 'Rol inválido.' }
    }

    // Corte inmediato de la auto-degradación (requisito 9). La RPC lo vuelve
    // a validar con p_actor_id, pero así ni siquiera se llega a la base.
    if (actor.id === userId && nextRole === 'customer') {
      return { error: SELF_DEMOTION_MESSAGE }
    }

    const admin = createAdminClient()
    const { data, error } = await admin.rpc('admin_set_user_role', {
      p_actor_id: actor.id,
      p_target_id: userId,
      p_new_role: nextRole,
    })
    handleError(error)

    const row = (data as AdminSetUserRoleRow[] | null)?.[0]

    switch (row?.status) {
      case 'unauthorized':
        // La RPC revalidó p_actor_id contra profiles y no es admin — no
        // debería pasar (requireAdmin() ya corrió), pero si pasa se corta.
        return { error: 'No autorizado para cambiar roles.' }
      case 'invalid_role':
        return { error: 'Rol inválido.' }
      case 'not_found':
        return { error: 'El usuario ya no existe.' }
      case 'self_demotion':
        return { error: SELF_DEMOTION_MESSAGE }
      case 'last_admin':
        return { error: LAST_ADMIN_MESSAGE }
      case 'updated':
      case 'noop':
        revalidatePath('/admin/clientes')
        return { role: row.new_role ?? nextRole }
      default:
        return { error: 'No se pudo cambiar el rol.' }
    }
  } catch (err) {
    return { error: errorMessage(err, 'No se pudo cambiar el rol') }
  }
}
