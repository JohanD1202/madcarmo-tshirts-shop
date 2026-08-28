'use client'

import { Copy, Mail, Phone } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { copyToClipboard } from '@/lib/utils/clipboard'

type AdminCustomerQuickActionsProps = {
  email: string | null
  phone: string | null
}

// Acciones rápidas del perfil de cliente (Admin -> Clientes -> [id]).
// Solo las que tienen infraestructura reutilizable HOY:
//   - Copiar correo / Copiar teléfono (portapapeles, sin backend)
//   - Escribir correo (mailto: — abre el cliente de correo del admin)
//
// "Editar cliente" y "Agregar nota interna" NO se incluyen: no existe una
// vía server-side para que un admin edite el profiles de otro usuario (solo
// self-service en /mi-cuenta) ni una tabla de notas. Crear eso sería un
// sistema nuevo, fuera del alcance pedido.
export default function AdminCustomerQuickActions({ email, phone }: AdminCustomerQuickActionsProps) {
  const { showToast } = useToast()

  async function copy(value: string, label: string) {
    const ok = await copyToClipboard(value)
    showToast(ok ? `${label} copiado` : `No se pudo copiar el ${label.toLowerCase()}`, ok ? 'success' : 'error')
  }

  const btn =
    'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} onClick={() => email && copy(email, 'Correo')} disabled={!email}>
        <Copy size={14} />
        Copiar correo
      </button>

      <button type="button" className={btn} onClick={() => phone && copy(phone, 'Teléfono')} disabled={!phone}>
        <Phone size={14} />
        Copiar teléfono
      </button>

      {email ? (
        <a href={`mailto:${email}`} className={btn}>
          <Mail size={14} />
          Escribir correo
        </a>
      ) : (
        <button type="button" className={btn} disabled>
          <Mail size={14} />
          Escribir correo
        </button>
      )}
    </div>
  )
}
