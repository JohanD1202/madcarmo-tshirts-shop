'use client'

import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function MiCuentaPage() {
  const supabase = createClient()
  const router = useRouter()

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/')
    router.refresh()
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="bg-white p-8 rounded-2xl shadow-sm w-full max-w-md">

        <h1 className="text-2xl font-semibold mb-6">Mi cuenta</h1>

        <button
          onClick={handleSignOut}
          className="w-full border border-black text-black py-3 rounded-lg hover:bg-black hover:text-white transition"
        >
          Cerrar sesión
        </button>

      </div>
    </div>
  )
}