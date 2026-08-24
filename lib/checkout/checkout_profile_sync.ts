import { createClient } from '@/lib/supabase/client'
import type { CheckoutCustomer } from '@/types/checkout'
import type { ProfileUpdate } from '@/types/database'

// 23505 = unique_violation en Postgres. profiles.document_number es UNIQUE
// (ver 20260726150000_checkout_database_refactor.sql): dos perfiles no
// pueden compartir el mismo documento. El nombre del constraint viene
// literal en error.message (confirmado contra la base real); no depende
// de error.details, que Supabase no siempre completa.
const POSTGRES_UNIQUE_VIOLATION = '23505'
const DOCUMENT_NUMBER_CONSTRAINT = 'profiles_document_number_key'

const DOCUMENT_CONFLICT_MESSAGE =
  'No pudimos actualizar tu perfil porque este documento ya está asociado a otra cuenta. Puedes continuar con tu compra.'

export type ProfileSyncResult =
  // Sin sesión (guest checkout): no hay fila de profiles que actualizar,
  // no es un error.
  | { status: 'skipped' }
  | { status: 'synced' }
  // El único caso con mensaje pensado para mostrarse al usuario: no
  // bloquea el checkout, solo informa por qué su perfil no se actualizó.
  | { status: 'document_conflict'; message: string }
  // Cualquier otro error de Supabase, ya registrado en consola para
  // debugging (ver syncBuyerInfoToProfile): no bloquea el checkout, y no
  // tiene mensaje propio para mostrar en UI.
  | { status: 'error' }

// Guarda nombre/documento/teléfono del comprador en profiles cuando hay una
// sesión activa. El checkout sigue funcionando sin cuenta (guest checkout):
// si no hay usuario autenticado, no existe fila de profiles que actualizar y
// esta función no hace nada. Ningún resultado de esta función bloquea el
// checkout: los datos que realmente usa el pedido (orders.customer_*)
// salen del estado del checkout (CheckoutBuyerInfo), no de `profiles` —
// ver lib/checkout/checkout_order_payload.ts. Sincronizar el perfil es
// solo una comodidad para la próxima compra, nunca un requisito. `phone`
// sigue el mismo criterio ("trim() || null") que ya usa
// updatePersonalDataAction (ver account_actions.ts) para el mismo campo
// desde Mi Cuenta.
export async function syncBuyerInfoToProfile(customer: CheckoutCustomer): Promise<ProfileSyncResult> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { status: 'skipped' }

  const updates: ProfileUpdate = {
    first_name: customer.firstName.trim(),
    second_name: customer.secondName.trim() || null,
    last_name: customer.lastName.trim(),
    second_last_name: customer.secondLastName.trim() || null,
    document_type: customer.documentType || null,
    document_number: customer.documentNumber.trim() || null,
    phone: customer.phone.trim() || null,
  }

  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)

  if (!error) return { status: 'synced' }

  // code/message/details/hint completos solo en desarrollo: son detalles
  // internos de Postgres, no deben quedar en logs de producción ni
  // llegarle al usuario.
  if (process.env.NODE_ENV === 'development') {
    console.error('No se pudo guardar la información del comprador en el perfil', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    })
  } else {
    console.error('No se pudo guardar la información del comprador en el perfil')
  }

  if (error.code === POSTGRES_UNIQUE_VIOLATION && error.message.includes(DOCUMENT_NUMBER_CONSTRAINT)) {
    return { status: 'document_conflict', message: DOCUMENT_CONFLICT_MESSAGE }
  }

  return { status: 'error' }
}
