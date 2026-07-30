import { createClient } from '@/lib/supabase/client'
import type { CheckoutCustomer } from '@/types/checkout'
import type { ProfileUpdate } from '@/types/database'

// Guarda nombre/documento del comprador en profiles cuando hay una sesión
// activa. El checkout sigue funcionando sin cuenta (guest checkout): si no
// hay usuario autenticado, no existe fila de profiles que actualizar y esta
// función no hace nada.
export async function syncBuyerInfoToProfile(customer: CheckoutCustomer): Promise<void> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const updates: ProfileUpdate = {
    first_name: customer.firstName.trim(),
    second_name: customer.secondName.trim() || null,
    last_name: customer.lastName.trim(),
    second_last_name: customer.secondLastName.trim() || null,
    document_type: customer.documentType || null,
    document_number: customer.documentNumber.trim() || null,
  }

  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)

  if (error) {
    // No bloquea el checkout: el dato sigue disponible en el estado local
    // (localStorage). Un fallo aquí no debe impedir que el usuario continúe.
    console.error('No se pudo guardar la información del comprador en el perfil', error)
  }
}
