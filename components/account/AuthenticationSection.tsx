import { KeyRound } from 'lucide-react'

// Botón inerte a propósito: sin flujo de definir/cambiar contraseña
// todavía (ni recuperación). hasPassword solo decide el texto mostrado —
// viene de user.identities (ver app/mi-cuenta/autenticacion/page.tsx), no
// de una columna propia: Supabase Auth es quien gestiona la contraseña.
export default function AuthenticationSection({ hasPassword }: { hasPassword: boolean }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Autenticación</h2>

      <div className="border border-gray-200 rounded-xl p-5 flex items-center gap-4 max-w-2xl">
        <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
          <KeyRound size={18} className="text-gray-400" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium">Contraseña</p>
          <p className="text-sm text-gray-500 mt-0.5">
            {hasPassword ? 'Ya tienes una contraseña definida para tu cuenta.' : 'Usted todavía no tiene una contraseña definida'}
          </p>
        </div>
        <button
          type="button"
          className="px-5 py-2.5 rounded-full text-sm font-medium border border-gray-300 hover:bg-gray-50 transition shrink-0"
        >
          {hasPassword ? 'Cambiar contraseña' : 'Definir contraseña'}
        </button>
      </div>
    </div>
  )
}
