import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getOrdersByProfile } from '@/lib/services/orders_service'
import OrdersSection from '@/components/account/OrdersSection'

export default async function PedidosPage() {
  // Cacheada por request (ver get_current_user.ts): reutiliza el mismo
  // auth.getUser() ya resuelto por el layout raíz y app/mi-cuenta/layout.tsx.
  const user = await getCurrentUser()
  if (!user) return null

  const orders = await getOrdersByProfile(user.id)

  return <OrdersSection orders={orders} />
}
