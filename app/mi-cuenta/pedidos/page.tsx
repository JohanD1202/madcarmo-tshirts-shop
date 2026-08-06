import { createClient } from '@/lib/supabase/server'
import { getOrdersByProfile } from '@/lib/services/orders_service'
import OrdersSection from '@/components/account/OrdersSection'

export default async function PedidosPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const orders = await getOrdersByProfile(user.id)

  return <OrdersSection orders={orders} />
}
