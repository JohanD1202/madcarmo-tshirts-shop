'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { LogOut } from 'lucide-react'
import ConfirmDialog from '@/components/admin/ConfirmDialog'

export default function SignOutButton() {
  const supabase = createClient()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  async function handleSignOut() {
    setPending(true)
    await supabase.auth.signOut()
    // Recarga completa a la Home en vez de router.push + router.refresh:
    // fuerza a que todos los Server Components se vuelvan a renderizar ya
    // sin sesión y elimina el estado intermedio ("Procesando..." en el
    // diálogo, menú de usuario aún con el correo, etc.) que a veces
    // quedaba en pantalla hasta recargar a mano. No cambia el destino
    // (sigue siendo "/") ni nada de la autenticación.
    window.location.assign('/')
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap text-gray-600 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-950/40 dark:hover:text-red-500 transition"
      >
        <LogOut size={16} />
        Cerrar sesión
      </button>

      <ConfirmDialog
        open={open}
        title="¿Cerrar sesión?"
        description="¿Estás seguro de que deseas cerrar sesión?"
        confirmLabel="Cerrar sesión"
        cancelLabel="Cancelar"
        pending={pending}
        danger
        onConfirm={handleSignOut}
        onCancel={() => setOpen(false)}
      />
    </>
  )
}
