import { createClient } from '@/lib/supabase/server'
import { getFavoriteTshirts, getFavoriteCaps, getFavoriteCombos } from '@/lib/services/favorites_service'
import FavoritesSection from '@/components/account/FavoritesSection'

export default async function FavoritosPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const [tshirts, caps, combos] = await Promise.all([
    getFavoriteTshirts(user.id),
    getFavoriteCaps(user.id),
    getFavoriteCombos(user.id),
  ])

  return <FavoritesSection tshirts={tshirts} caps={caps} combos={combos} />
}
