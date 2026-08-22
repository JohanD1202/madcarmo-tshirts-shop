'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Address } from '@/types/database'

const COLUMNS = 'id, profile_id, label, recipient_name, department, city, address, neighborhood, complement, is_default, created_at, updated_at'

type UseSavedAddressesResult = {
  addresses: Address[]
  // false tanto si ya cargó como si el visitante no tiene sesión (guest
  // checkout, ver Caso 1 del checkout): en ambos casos el checkout debe
  // dejar de esperar y comportarse como hoy.
  isLoading: boolean
  // Única señal de identidad que el checkout puede usar para decidir qué
  // mostrar/autocompletar (ver requisito "autocompletado SOLO para
  // usuarios autenticados") — nunca navegador/IP/localStorage. Se resuelve
  // del mismo getUser() de abajo, sin queries adicionales.
  isAuthenticated: boolean
}

// Direcciones guardadas del comprador autenticado, para autocompletar el
// paso de envío del checkout (ver DeliveryMethodStep / CarritoPage). Sin
// sesión (guest checkout) no se consulta nada: RLS ("owner selects own
// addresses") igualmente lo impediría, pero evitar el roundtrip es más
// directo que dejar que la query vuelva vacía por policy.
export function useSavedAddresses(): UseSavedAddressesResult {
  const [addresses, setAddresses] = useState<Address[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()

    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        if (!cancelled) {
          setIsAuthenticated(false)
          setIsLoading(false)
        }
        return
      }

      // Predeterminada primero (is_default desc), más reciente primero como
      // desempate (created_at desc) — mismo orden que getAddressesByProfile
      // (addresses_service.ts, usado por Mi Cuenta → Direcciones).
      const { data } = await supabase
        .from('addresses')
        .select(COLUMNS)
        .eq('profile_id', user.id)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })

      if (!cancelled) {
        setIsAuthenticated(true)
        setAddresses((data ?? []) as Address[])
        setIsLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  return { addresses, isLoading, isAuthenticated }
}
