import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { Address, AddressInsert } from '@/types/database'

const COLUMNS = 'id, profile_id, label, recipient_name, department, city, address, neighborhood, complement, is_default, created_at, updated_at'

// Direcciones guardadas del usuario — la predeterminada siempre primera
// (is_default desc), y entre las demás, la más reciente primero
// (created_at desc) como criterio de desempate. RLS ("owner selects own
// addresses", ver 20260806010000_account_addresses.sql) ya restringe esto
// a profile_id = auth.uid(); el filtro .eq de abajo es además explícito
// para que la consulta sea legible sin depender de leer la policy.
export async function getAddressesByProfile(profileId: string): Promise<Address[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('addresses')
    .select(COLUMNS)
    .eq('profile_id', profileId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })

  handleError(error)

  return (data ?? []) as Address[]
}

// Siempre inserta con is_default = FALSE, sin importar input.is_default:
// insertar directamente en TRUE podría chocar con la dirección
// predeterminada existente del perfil (índice único parcial
// addresses_one_default_per_profile) y además se saltaría el locking de
// setDefaultAddress. Si el usuario pidió marcarla como predeterminada al
// crearla, se aplica en un segundo paso, por el mismo camino controlado
// que usa el resto de la UI.
export async function createAddress(profileId: string, input: AddressInsert): Promise<Address> {
  const supabase = await createClient()
  const { is_default: wantsDefault, ...rest } = input

  const { data, error } = await supabase
    .from('addresses')
    .insert({ profile_id: profileId, ...rest, is_default: false })
    .select(COLUMNS)
    .single()

  handleError(error)

  const address = data as Address

  if (wantsDefault) {
    await setDefaultAddress(address.id)
    address.is_default = true
  }

  return address
}

// La policy "owner deletes own addresses" ya impide borrar direcciones de
// otro perfil; el .eq('profile_id', profileId) es defensa en profundidad
// explícita, igual que en getAddressesByProfile.
export async function deleteAddress(profileId: string, addressId: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('addresses').delete().eq('id', addressId).eq('profile_id', profileId)

  handleError(error)
}

// Único camino soportado para cambiar cuál dirección es la
// predeterminada: delega en la función set_default_address (ver
// 20260806010000_account_addresses.sql), que hace row-locking explícito
// sobre todas las direcciones del perfil antes de desmarcar la anterior y
// marcar esta — así dos solicitudes concurrentes para el mismo perfil no
// pueden dejar dos direcciones predeterminadas (ver comentario de la
// función en la migración).
export async function setDefaultAddress(addressId: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_default_address', { p_address_id: addressId })

  handleError(error)
}
