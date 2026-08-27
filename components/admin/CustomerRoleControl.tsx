'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldCheck, User } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'
import { changeUserRoleAction } from '@/lib/actions/admin_customers_actions'
import { USER_ROLE_LABELS, oppositeRole, type UserRole } from '@/lib/constants/user_roles'

type CustomerRoleControlProps = {
  userId: string
  currentRole: UserRole
}

// Privilegios administrativos REALES del proyecto (auditados: proxy.ts
// bloquea /admin/*, requireAdmin() protege cada Server Action de admin,
// is_admin() protege las policies RLS de escritura del catálogo/campañas/
// stock, y app/layout.tsx muestra el enlace "Panel Admin"). No se
// prometen privilegios que no existan.
const ADMIN_PRIVILEGES = [
  'Acceso al panel de administración y a todas sus secciones.',
  'Clientes: ver el listado y cambiar el rol de otros usuarios.',
  'Catálogo: crear, editar y eliminar Camisetas, Gorras, Combos, Colecciones y Etiquetas.',
  'Promociones y Cupones de descuento.',
  'Campañas, incluida la campaña destacada del inicio.',
  'Stock e inventario.',
  'Pedidos: ver todos los pedidos y cambiar su estado.',
  'El enlace "Panel Admin" en la cabecera del sitio.',
]

function RoleBadge({ role }: { role: UserRole }) {
  const isAdmin = role === 'admin'
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full whitespace-nowrap font-medium ${
        isAdmin
          ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
          : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
      }`}
    >
      {isAdmin ? <ShieldCheck size={12} /> : <User size={12} />}
      {USER_ROLE_LABELS[role]}
    </span>
  )
}

// La columna "Rol" de Admin -> Clientes: el badge funciona como botón.
// Al hacer click NO cambia el rol — abre un ConfirmDialog (el mismo
// componente que usan las operaciones sensibles del panel, ej.
// DeleteTagButton). Solo tras confirmar se llama a la Server Action.
export default function CustomerRoleControl({ userId, currentRole }: CustomerRoleControlProps) {
  const router = useRouter()
  const [role, setRole] = useState<UserRole>(currentRole)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  const target = oppositeRole(role)
  const toAdmin = target === 'admin'

  function handleConfirm() {
    setError('')
    startTransition(async () => {
      const result = await changeUserRoleAction({ userId, nextRole: target })

      if (result.error) {
        setError(result.error)
        return
      }

      setRole(result.role ?? target)
      setOpen(false)
      // Refresca el listado server-side con la MISMA URL -> se respetan los
      // filtros activos y una fila que dejó de cumplirlos desaparece (y
      // viceversa), sin recargar el navegador ni cerrar sesión.
      router.refresh()
    })
  }

  const description = (
    <div className="space-y-2">
      <p>
        {toAdmin ? (
          <>
            Este usuario <strong>ganará privilegios administrativos</strong>:
          </>
        ) : (
          <>
            Este usuario <strong>perderá los privilegios administrativos</strong> y dejará de tener
            acceso al panel de administración y a las funciones exclusivas para administradores. Incluye:
          </>
        )}
      </p>
      <ul className="list-disc pl-5 space-y-1">
        {ADMIN_PRIVILEGES.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 px-3 py-2">
        Operación sensible: afecta el acceso de seguridad de este usuario.
      </p>
      {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError('')
          setOpen(true)
        }}
        aria-label={`Cambiar rol de ${USER_ROLE_LABELS[role]} a ${USER_ROLE_LABELS[target]}`}
        title="Cambiar rol"
        className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-black hover:opacity-80 transition"
      >
        <RoleBadge role={role} />
      </button>

      <ConfirmDialog
        open={open}
        title={toAdmin ? '¿Cambiar rol a Admin?' : '¿Cambiar rol a Cliente?'}
        description={description}
        confirmLabel={toAdmin ? 'Convertir en Admin' : 'Cambiar a Cliente'}
        cancelLabel="Cancelar"
        danger={!toAdmin}
        pending={isPending}
        onCancel={() => setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  )
}
