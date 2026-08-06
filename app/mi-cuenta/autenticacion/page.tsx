import { createClient } from '@/lib/supabase/server'
import AuthenticationSection from '@/components/account/AuthenticationSection'

export default async function AutenticacionPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const hasPassword = (user.identities ?? []).some((identity) => identity.provider === 'email')

  return <AuthenticationSection hasPassword={hasPassword} />
}
