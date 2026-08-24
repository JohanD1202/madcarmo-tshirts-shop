import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getFavoriteTshirts, getFavoriteCaps, getFavoriteCombos } from '@/lib/services/favorites_service'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import FavoritesSection from '@/components/account/FavoritesSection'

export default async function FavoritosPage() {
  // Cacheada por request (ver get_current_user.ts): reutiliza el mismo
  // auth.getUser() ya resuelto por el layout raíz y app/mi-cuenta/layout.tsx.
  const user = await getCurrentUser()
  if (!user) return null

  const [tshirts, caps, combos] = await Promise.all([
    getFavoriteTshirts(user.id),
    getFavoriteCaps(user.id),
    getFavoriteCombos(user.id),
  ])

  // Disponibilidad dinámica de TODOS los combos favoritos, en UNA sola
  // consulta en lote — misma fuente de verdad que /combos y
  // /combos/[slug] (ver get_combo_availability / getComboAvailability),
  // nunca una consulta por tarjeta.
  const comboAvailability = await getComboAvailability(combos.map(({ combo }) => combo.id))

  return <FavoritesSection tshirts={tshirts} caps={caps} combos={combos} comboAvailability={comboAvailability} />
}
