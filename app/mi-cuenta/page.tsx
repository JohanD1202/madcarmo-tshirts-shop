import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import PersonalDataSection from '@/components/account/PersonalDataSection'
import type { Profile } from '@/types/database'

const PROFILE_COLUMNS = 'id, role, address, phone, first_name, second_name, last_name, second_last_name, document_type, document_number'

export default async function MiCuentaPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).single()
  handleError(error)

  return <PersonalDataSection profile={data as Profile} email={user.email ?? ''} />
}
