'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth/require_user'
import { createClient } from '@/lib/supabase/server'
import { type ActionState, errorMessage } from './action_state'
import { createAddress, deleteAddress, setDefaultAddress } from '@/lib/services/addresses_service'
import { handleError, AppError } from '@/lib/errors/app_error'
import { isValidDocumentType, isValidDocumentNumber } from '@/lib/utils/document_validation'
import type { ProfileUpdate, DocumentType, AddressInsert } from '@/types/database'

const NAME_REGEX = /^[A-Za-zÀ-ÿ\s]{2,}$/
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/

// 23505 = unique_violation en Postgres. profiles.document_number es UNIQUE
// (ver checkout_profile_sync.ts, mismo caso).
const POSTGRES_UNIQUE_VIOLATION = '23505'
const DOCUMENT_NUMBER_CONSTRAINT = 'profiles_document_number_key'

export async function updatePersonalDataAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()

    const firstName = (formData.get('firstName') as string | null)?.trim() ?? ''
    const secondName = (formData.get('secondName') as string | null)?.trim() ?? ''
    const lastName = (formData.get('lastName') as string | null)?.trim() ?? ''
    const secondLastName = (formData.get('secondLastName') as string | null)?.trim() ?? ''
    const documentType = (formData.get('documentType') as string | null) ?? ''
    const documentNumber = (formData.get('documentNumber') as string | null)?.trim() ?? ''
    const phone = (formData.get('phone') as string | null)?.trim() ?? ''

    if (!NAME_REGEX.test(firstName)) return { error: 'Ingresa un primer nombre válido' }
    if (secondName && !NAME_REGEX.test(secondName)) return { error: 'Ingresa un segundo nombre válido' }
    if (!NAME_REGEX.test(lastName)) return { error: 'Ingresa un primer apellido válido' }
    if (secondLastName && !NAME_REGEX.test(secondLastName)) return { error: 'Ingresa un segundo apellido válido' }
    if (documentType && !isValidDocumentType(documentType)) {
      return { error: 'Selecciona un tipo de documento válido' }
    }
    // Un número sin tipo no se puede validar (cada tipo tiene su propia
    // clase de caracteres, ver document_validation.ts) — a diferencia del
    // checkout, acá ambos siguen siendo opcionales SI se dejan los dos
    // vacíos, pero uno solo no alcanza.
    if (documentNumber && !documentType) {
      return { error: 'Selecciona el tipo de documento correspondiente' }
    }
    if (documentNumber && documentType && !isValidDocumentNumber(documentType, documentNumber)) {
      return { error: 'Ingresa un número de documento válido para el tipo seleccionado' }
    }
    if (phone && (!PHONE_REGEX.test(phone) || phone.replace(/\D/g, '').length < 7)) {
      return { error: 'Ingresa un teléfono válido' }
    }

    const updates: ProfileUpdate = {
      first_name: firstName,
      second_name: secondName || null,
      last_name: lastName,
      second_last_name: secondLastName || null,
      document_type: (documentType as DocumentType) || null,
      document_number: documentNumber || null,
      phone: phone || null,
    }

    const supabase = await createClient()
    const { error } = await supabase.from('profiles').update(updates).eq('id', user.id)

    if (error) {
      if (error.code === POSTGRES_UNIQUE_VIOLATION && error.message.includes(DOCUMENT_NUMBER_CONSTRAINT)) {
        return { error: 'Este documento ya está asociado a otra cuenta' }
      }
      handleError(error)
    }

    revalidatePath('/mi-cuenta')
    return { success: 'Tus datos se actualizaron correctamente' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar tus datos') }
  }
}

export async function addAddressAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()

    const label = (formData.get('label') as string | null)?.trim() ?? ''
    const recipientName = (formData.get('recipientName') as string | null)?.trim() ?? ''
    const department = (formData.get('department') as string | null)?.trim() ?? ''
    const city = (formData.get('city') as string | null)?.trim() ?? ''
    const address = (formData.get('address') as string | null)?.trim() ?? ''
    const neighborhood = (formData.get('neighborhood') as string | null)?.trim() ?? ''
    const complement = (formData.get('complement') as string | null)?.trim() ?? ''
    const isDefault = formData.get('isDefault') === 'true'

    if (!label) return { error: 'El nombre de la dirección es requerido' }
    if (!NAME_REGEX.test(recipientName)) return { error: 'Ingresa un nombre de destinatario válido' }
    if (!department) return { error: 'Selecciona un departamento' }
    if (!city) return { error: 'Selecciona un municipio' }
    if (!address) return { error: 'La dirección es requerida' }
    if (!neighborhood) return { error: 'El barrio o conjunto es requerido' }

    const input: AddressInsert = {
      label,
      recipient_name: recipientName,
      department,
      city,
      address,
      neighborhood,
      complement: complement || null,
      is_default: isDefault,
    }
    await createAddress(user.id, input)

    revalidatePath('/mi-cuenta/direcciones')
    return { success: 'Dirección añadida' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al añadir la dirección') }
  }
}

export async function deleteAddressAction(addressId: string): Promise<{ error?: string }> {
  try {
    const user = await requireUser()

    if (!addressId) throw new AppError('Falta el identificador de la dirección', 'MISSING_ADDRESS_ID')

    await deleteAddress(user.id, addressId)

    revalidatePath('/mi-cuenta/direcciones')
    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la dirección') }
  }
}

export async function setDefaultAddressAction(addressId: string): Promise<{ error?: string }> {
  try {
    await requireUser()

    if (!addressId) throw new AppError('Falta el identificador de la dirección', 'MISSING_ADDRESS_ID')

    await setDefaultAddress(addressId)

    revalidatePath('/mi-cuenta/direcciones')
    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al marcar la dirección como predeterminada') }
  }
}
