import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import AccountNavigation from '@/components/account/AccountNavigation'
import SignOutButton from '@/components/account/SignOutButton'

export default async function MiCuentaLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  // proxy.ts ya redirige a /login si no hay sesión antes de llegar aquí;
  // esta consulta solo determina si se muestra el botón "Panel Admin".
  const { data: { user } } = await supabase.auth.getUser()
  const { data: profile } = user
    ? await supabase.from('profiles').select('role').eq('id', user.id).single()
    : { data: null }
  const isAdmin = profile?.role === 'admin'

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-2xl font-semibold mb-6" style={{ fontFamily: 'Fredoka' }}>
          Mi cuenta
        </h1>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-3 mb-6 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            <AccountNavigation />
            <div className="ml-auto pl-2 border-l border-gray-200 shrink-0">
              <SignOutButton />
            </div>
          </div>
        </div>

        {isAdmin && (
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-black mb-6 transition"
          >
            <ShieldCheck size={16} />
            Panel Admin
          </Link>
        )}

        {children}
      </div>
    </div>
  )
}
