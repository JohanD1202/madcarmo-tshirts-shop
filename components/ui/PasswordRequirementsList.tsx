'use client'

import { Check, X } from 'lucide-react'
import { PASSWORD_REQUIREMENTS } from '@/lib/auth/password_rules'

// Checklist en vivo de requisitos de contraseña, reutilizado en Registro y
// Definir/Cambiar contraseña (Mi Cuenta) — nunca en Login, donde el
// usuario solo introduce una contraseña ya existente. Las reglas vienen de
// PASSWORD_REQUIREMENTS (lib/auth/password_rules.ts), la misma fuente que
// usa la validación real de servidor, así que este checklist no puede
// quedar desincronizado de lo que efectivamente se exige.
export default function PasswordRequirementsList({ password }: { password: string }) {
  return (
    <ul className="text-xs mt-2 space-y-1">
      {PASSWORD_REQUIREMENTS.map((requirement) => {
        const met = requirement.test(password)
        return (
          <li
            key={requirement.id}
            className={`flex items-center gap-1.5 ${met ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
          >
            {met ? <Check size={14} /> : <X size={14} />}
            {requirement.label}
          </li>
        )
      })}
    </ul>
  )
}
