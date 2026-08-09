import { createClient } from '@/lib/supabase/server'
import { getAddressesByProfile } from '@/lib/services/addresses_service'
import AddressesSection from '@/components/account/AddressesSection'

export default async function DireccionesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const addresses = await getAddressesByProfile(user.id)

  return <AddressesSection addresses={addresses} />
}
