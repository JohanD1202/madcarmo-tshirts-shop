'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const COLUMNS = 'first_name, second_name, last_name, second_last_name, document_type, document_number, phone'

export type CheckoutProfileAutofill = {
  firstName: string
  secondName: string
  lastName: string
  secondLastName: string
  documentType: string
  documentNumber: string
  phone: string
  email: string
}

// Datos personales guardados (Mi Cuenta → Datos personales, tabla
// `profiles`) para autocompletar el paso 2 del checkout (BuyerInfoForm) —
// mismo criterio que useSavedAddresses.ts para direcciones (mismo patrón
// getUser() + select, RLS "owner selects own profile" restringe igual),
// pero sobre `profiles` en vez de `addresses`: son dos tablas/formularios
// distintos en Mi Cuenta, así que se resuelven con dos hooks chicos en vez
// de mezclar ambos datos en uno solo. Sin sesión (guest checkout), null
// inmediato — evita el roundtrip.
export function useCheckoutProfileAutofill(): CheckoutProfileAutofill | null {
  const [profile, setProfile] = useState<CheckoutProfileAutofill | null>(null)

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()

    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return

      const { data } = await supabase.from('profiles').select(COLUMNS).eq('id', user.id).maybeSingle()
      if (cancelled || !data) return

      setProfile({
        firstName: data.first_name ?? '',
        secondName: data.second_name ?? '',
        lastName: data.last_name ?? '',
        secondLastName: data.second_last_name ?? '',
        documentType: data.document_type ?? '',
        documentNumber: data.document_number ?? '',
        phone: data.phone ?? '',
        email: user.email ?? '',
      })
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  return profile
}
