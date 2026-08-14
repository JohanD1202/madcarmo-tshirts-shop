import { createClient } from '@/lib/supabase/server'
import { getFavoriteTshirts } from '@/lib/services/favorites_service'
import FavoritesSection from '@/components/account/FavoritesSection'

export default async function FavoritosPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const items = await getFavoriteTshirts(user.id)

  return <FavoritesSection items={items} />
}
