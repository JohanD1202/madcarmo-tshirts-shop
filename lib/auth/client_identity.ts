'use client'

import { createClient } from '@/lib/supabase/client'

// Fuente única de "quién es el usuario actual" para stores de cliente que
// necesitan aislar datos por cuenta (carrito, borrador de checkout — ver
// cart_store.ts / checkout_buyer_info_store.ts). Ambos se suscriben acá en
// vez de escuchar onAuthStateChange cada uno por su cuenta, para no
// duplicar esa lógica ni terminar con dos listeners reaccionando de forma
// ligeramente distinta al mismo evento.
export const GUEST_IDENTITY = 'guest'

type IdentityChangeListener = (next: string, previous: string) => void

let current = GUEST_IDENTITY
let resolved = false
const resolveListeners = new Set<() => void>()
const changeListeners = new Set<IdentityChangeListener>()

function notifyResolved(): void {
  resolveListeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  const supabase = createClient()

  // getSession() lee la sesión ya persistida localmente (sin round-trip al
  // servidor, a diferencia de getUser() — ver Header.tsx), así que la
  // resolución inicial tarda apenas un microtask, no una petición de red.
  supabase.auth.getSession().then(({ data }) => {
    current = data.session?.user.id ?? GUEST_IDENTITY
    resolved = true
    notifyResolved()
  })

  supabase.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? GUEST_IDENTITY
    resolved = true

    if (next === current) {
      notifyResolved()
      return
    }

    const previous = current
    current = next
    changeListeners.forEach((listener) => listener(next, previous))
    notifyResolved()
  })
}

export function getCurrentIdentity(): string {
  return current
}

export function isIdentityResolved(): boolean {
  return resolved
}

// Dispara cuando la identidad inicial termina de resolverse. Si ya está
// resuelta al momento de suscribirse, dispara de inmediato (evita que un
// consumidor que arranca tarde se quede esperando un evento que ya pasó).
export function onIdentityResolved(listener: () => void): () => void {
  if (resolved) {
    listener()
    return () => {}
  }
  resolveListeners.add(listener)
  return () => resolveListeners.delete(listener)
}

// Dispara solo en transiciones reales de identidad (login, logout, o un
// cambio directo de cuenta) — nunca en eventos como TOKEN_REFRESHED que no
// cambian quién es el usuario actual.
export function onIdentityChange(listener: IdentityChangeListener): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}
