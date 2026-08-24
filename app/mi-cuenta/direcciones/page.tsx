import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getAddressesByProfile } from '@/lib/services/addresses_service'
import AddressesSection from '@/components/account/AddressesSection'

export default async function DireccionesPage() {
  // Cacheada por request (ver get_current_user.ts): reutiliza el mismo
  // auth.getUser() ya resuelto por el layout raíz y app/mi-cuenta/layout.tsx.
  const user = await getCurrentUser()
  if (!user) return null

  const addresses = await getAddressesByProfile(user.id)

  return <AddressesSection addresses={addresses} />
}
