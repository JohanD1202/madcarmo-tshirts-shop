'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/contexts/ToastContext'

type FavoritesContextValue = {
  // Sesión ya resuelta (getUser() respondió, sea con o sin usuario) — lo
  // usa ProductPurchasePanel para saber cuándo es seguro procesar el
  // parámetro ?favorite= tras volver de login/registro (ver flujo de
  // "usuario no autenticado se autentica").
  isAuthenticated: boolean
  // true desde el montaje hasta que favoriteIds está garantizado completo
  // y correcto para la sesión actual: no solo que la sesión ya se resolvió
  // (eso es isAuthenticated), sino que además, si hay usuario, la consulta
  // a `favorites` para ESE usuario ya respondió. Sin esto, FavoritesSection
  // no tiene forma de distinguir "todavía no sé si tiene favoritos" de
  // "confirmé que no tiene" — ver bug de /mi-cuenta/favoritos vaciándose al
  // recargar.
  isLoading: boolean
  // true si la última consulta de favoritos (la de arriba) falló. Mientras
  // esté en true, favoriteIds NO es confiable (se queda con el valor que
  // tenía antes del error) — FavoritesSection debe evitar reconciliar su
  // lista contra un Set que no representa la realidad, para no confundir
  // "no pude cargar tus favoritos" con "no tienes favoritos".
  hasError: boolean
  favoriteIds: Set<string>
  isFavorite: (tshirtId: string) => boolean
  // Camiseta con un add/remove en curso contra Supabase — bloquea nuevos
  // clics sobre esa misma camiseta mientras dura (ver FavoriteButton).
  isPending: (tshirtId: string) => boolean
  // authRedirectPath: ruta (usePathname(), sin origin) desde la que se
  // hizo click — si no hay sesión, se agrega a los enlaces de
  // login/registro como `?favorite=<tshirtId>` para poder guardar el
  // favorito automáticamente al volver ya autenticado (ver
  // ProductPurchasePanel.tsx).
  toggleFavorite: (tshirtId: string, authRedirectPath?: string) => Promise<void>
  // Solo agrega (nunca quita) — usado por el flujo de "recordar" tras
  // login/registro, donde nunca se quiere alternar un favorito que ya
  // existiera.
  addFavorite: (tshirtId: string) => Promise<void>
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null)

function toggleSet(set: Set<string>, id: string, present: boolean): Set<string> {
  const next = new Set(set)
  if (present) next.add(id)
  else next.delete(id)
  return next
}

function buildAuthHref(base: '/login' | '/registro', tshirtId: string, authRedirectPath?: string): string {
  if (!authRedirectPath) return base
  const separator = authRedirectPath.includes('?') ? '&' : '?'
  const next = `${authRedirectPath}${separator}favorite=${tshirtId}`
  return `${base}?next=${encodeURIComponent(next)}`
}

function AddedToFavoritesMessage() {
  return (
    <span>
      Producto agregado a Favoritos.{' '}
      <Link href="/mi-cuenta/favoritos" className="underline font-medium">
        Ver Favoritos
      </Link>
    </span>
  )
}

function UnauthenticatedFavoriteMessage({ tshirtId, authRedirectPath }: { tshirtId: string; authRedirectPath?: string }) {
  return (
    <span>
      Necesitas{' '}
      <Link href={buildAuthHref('/registro', tshirtId, authRedirectPath)} className="underline font-medium">
        Regístrarte
      </Link>
      {' o '}
      <Link href={buildAuthHref('/login', tshirtId, authRedirectPath)} className="underline font-medium">
        Iniciar Sesión
      </Link>
      {' antes de agregar un producto a la lista'}
    </span>
  )
}

// Única fuente de verdad de Favoritos, montada una vez en app/layout.tsx
// (mismo lugar/patrón que CartProvider/ThemeProvider) — así el corazón de
// ProductCard, el de ProductPurchasePanel y la lista de "Mis Favoritos"
// leen y escriben siempre el mismo estado, sin duplicar la sesión ni la
// lista de ids favoritos en cada componente. La sesión se resuelve igual
// que en Header.tsx (getUser() + onAuthStateChange) porque no existe un
// AuthContext propio en el proyecto; los favoritos en sí SIEMPRE viven en
// Supabase (tabla `favorites`, ver 20260818000000_favorites.sql) — nunca
// solo en localStorage, a diferencia del carrito.
export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set())
  const { showToast } = useToast()

  useEffect(() => {
    const supabase = createClient()

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user)
      setIsAuthenticated(true)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setIsAuthenticated(true)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Antes, este efecto solo dependía de `user` y marcaba "cargado"
  // implícitamente en cuanto isAuthenticated se volvía true (efecto de
  // arriba) — pero isAuthenticated=true solo significa "ya sé si hay
  // sesión", no "ya sé cuáles son los favoritos": esta consulta a
  // `favorites` es un segundo viaje de red, independiente y más lento.
  // FavoritesSection filtraba su lista contra favoriteIds apenas
  // isAuthenticated pasaba a true, así que en una recarga (F5) alcanzaba
  // a filtrar contra el Set todavía vacío (esta consulta no había
  // terminado) y vaciaba "Mis Favoritos" para siempre — nada volvía a
  // repoblarlo porque ese filtro es de una sola vía. `isLoading` cierra
  // exactamente esa ventana: se mantiene en true hasta que esta consulta
  // (o su equivalente para "no hay usuario") termina de verdad.
  useEffect(() => {
    if (!isAuthenticated) return

    if (!user) {
      /* eslint-disable react-hooks/set-state-in-effect -- limpia el Set al
         cerrar sesión (sincroniza con un sistema externo, la sesión de
         Supabase, no una derivación de props/estado). */
      setFavoriteIds(new Set())
      setIsLoading(false)
      setHasError(false)
      /* eslint-enable react-hooks/set-state-in-effect */
      return
    }

    let cancelled = false
    const supabase = createClient()
    // Arranca una nueva carga cada vez que cambia el usuario resuelto
    // (sincroniza con la sesión de Supabase, no una derivación de
    // props/estado).
    setIsLoading(true)
    setHasError(false)

    supabase
      .from('favorites')
      .select('tshirt_id')
      .eq('profile_id', user.id)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          showToast('No se pudieron cargar tus Favoritos. Intenta de nuevo.', 'error')
          setIsLoading(false)
          setHasError(true)
          return
        }
        setFavoriteIds(new Set((data ?? []).map((row) => row.tshirt_id as string)))
        setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user, isAuthenticated, showToast])

  const isFavorite = useCallback((tshirtId: string) => favoriteIds.has(tshirtId), [favoriteIds])
  const isPending = useCallback((tshirtId: string) => pendingIds.has(tshirtId), [pendingIds])

  const addFavorite = useCallback(
    async (tshirtId: string) => {
      if (!user || favoriteIds.has(tshirtId) || pendingIds.has(tshirtId)) return

      setPendingIds((current) => toggleSet(current, tshirtId, true))
      setFavoriteIds((current) => toggleSet(current, tshirtId, true))

      const supabase = createClient()
      const { error } = await supabase
        .from('favorites')
        .upsert({ profile_id: user.id, tshirt_id: tshirtId }, { onConflict: 'profile_id,tshirt_id', ignoreDuplicates: true })

      setPendingIds((current) => toggleSet(current, tshirtId, false))

      if (error) {
        setFavoriteIds((current) => toggleSet(current, tshirtId, false))
        showToast('No se pudo agregar a Favoritos. Intenta de nuevo.', 'error')
        return
      }

      showToast(<AddedToFavoritesMessage />, 'success', 'bottom-left')
    },
    [user, favoriteIds, pendingIds, showToast]
  )

  const removeFavorite = useCallback(
    async (tshirtId: string) => {
      if (!user || pendingIds.has(tshirtId)) return

      setPendingIds((current) => toggleSet(current, tshirtId, true))
      setFavoriteIds((current) => toggleSet(current, tshirtId, false))

      const supabase = createClient()
      const { error } = await supabase.from('favorites').delete().eq('profile_id', user.id).eq('tshirt_id', tshirtId)

      setPendingIds((current) => toggleSet(current, tshirtId, false))

      if (error) {
        setFavoriteIds((current) => toggleSet(current, tshirtId, true))
        showToast('No se pudo quitar de Favoritos. Intenta de nuevo.', 'error')
      }
    },
    [user, pendingIds, showToast]
  )

  const toggleFavorite = useCallback(
    async (tshirtId: string, authRedirectPath?: string) => {
      if (!user) {
        showToast(<UnauthenticatedFavoriteMessage tshirtId={tshirtId} authRedirectPath={authRedirectPath} />, 'info', 'bottom-left')
        return
      }

      if (favoriteIds.has(tshirtId)) {
        await removeFavorite(tshirtId)
      } else {
        await addFavorite(tshirtId)
      }
    },
    [user, favoriteIds, addFavorite, removeFavorite, showToast]
  )

  const value = useMemo<FavoritesContextValue>(
    () => ({ isAuthenticated, isLoading, hasError, favoriteIds, isFavorite, isPending, toggleFavorite, addFavorite }),
    [isAuthenticated, isLoading, hasError, favoriteIds, isFavorite, isPending, toggleFavorite, addFavorite]
  )

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
}

export function useFavorites(): FavoritesContextValue {
  const context = useContext(FavoritesContext)
  if (!context) throw new Error('useFavorites debe usarse dentro de un FavoritesProvider')
  return context
}
