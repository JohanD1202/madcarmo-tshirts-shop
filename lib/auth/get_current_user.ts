import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

// Superset de columnas de `profiles` que necesita cualquier consumidor
// dentro de UN request (app/layout.tsx y app/mi-cuenta/layout.tsx solo leen
// `.role`; app/mi-cuenta/page.tsx necesita el resto para PersonalDataSection)
// — un único SELECT con todas cubre a los tres sin que ninguno tenga que
// pedir una proyección distinta (lo que rompería la deduplicación de
// cache(), que memoiza por argumentos, no por columnas seleccionadas).
export const PROFILE_COLUMNS =
  'id, role, address, phone, first_name, second_name, last_name, second_last_name, document_type, document_number'

// Usuario autenticado actual, para Server Components (layout.tsx/page.tsx
// bajo /mi-cuenta) — NUNCA para Server Actions, que deben seguir usando
// requireUser()/requireAdmin() sin cache() (ver comentario en
// require_user.ts: son alcanzables por POST directo, cada invocación es su
// propia verificación, no comparte render tree con nada).
//
// Envuelta en React cache(): MiCuentaLayout y la página bajo /mi-cuenta que
// Next.js renderiza junto a él en la MISMA request llaman esto por
// separado — sin cache(), cada vista de /mi-cuenta/* hacía dos round-trips
// idénticos a auth.getUser() (que, a diferencia de getSession(), sí
// revalida contra el servidor de Supabase Auth). Deduplicación dentro de UN
// request, nunca entre requests/usuarios (sin TTL, sin revalidate) — mismo
// patrón que ya usa tshirts_service.getTshirtBySlug.
export const getCurrentUser = cache(async () => {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
})

// Fila de `profiles` (PROFILE_COLUMNS) del usuario dado, cacheada por
// request y por userId — app/layout.tsx (link "Panel Admin" del Header),
// app/mi-cuenta/layout.tsx (mismo link) y app/mi-cuenta/page.tsx (datos
// personales completos) la piden con el MISMO userId dentro de una misma
// request a /mi-cuenta/*, así que comparten esta única consulta en vez de
// repetirla hasta 3 veces. Devuelve el resultado crudo de Supabase (data +
// error), sin lanzar ni interpretar el error acá: cada llamador decide su
// propia política exactamente como antes (app/layout.tsx ignora el error y
// trata `data` ausente como "no admin"; app/mi-cuenta/page.tsx sigue
// llamando handleError explícitamente) — unificar esa política sí cambiaría
// comportamiento, así que esta función deliberadamente no lo hace.
export const getProfileByUserId = cache(async (userId: string) => {
  const supabase = await createClient()
  return supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).single()
})
