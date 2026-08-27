import type { UserRole } from '@/types/database'

// Fuente runtime de los valores de profiles.role. El `satisfies` cruza con
// el union de types/database.ts: si algún día se agrega un rol, este
// archivo deja de compilar hasta actualizarlo (y viceversa).
export const USER_ROLES = ['admin', 'customer'] as const satisfies readonly UserRole[]

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  customer: 'Cliente',
}

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value)
}

// El rol "opuesto" — el destino de un cambio desde la columna "Rol" de
// Admin -> Clientes (Admin <-> Cliente, no hay más opciones).
export function oppositeRole(role: UserRole): UserRole {
  return role === 'admin' ? 'customer' : 'admin'
}

export type { UserRole }
