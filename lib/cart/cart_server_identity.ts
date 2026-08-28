import { cookies } from 'next/headers'
import { randomBytes, createHash } from 'crypto'
import { createClient } from '@/lib/supabase/server'

// ============================================================
// Identidad del carrito server-side (Fase 1) — SOLO servidor.
// ============================================================
// Este módulo importa `next/headers` y por lo tanto NUNCA debe importarse
// desde un componente 'use client' ni desde lib/cart/cart_store.ts. El
// puente cliente -> servidor es exclusivamente lib/actions/cart_actions.ts
// ('use server').
//
// - Autenticado: la identidad es auth.getUser().id (la sesión real,
//   revalidada contra Supabase Auth — mismo criterio que requireUser()).
//   NUNCA se acepta un profile_id del navegador.
// - Invitado: un token opaco de 256 bits que vive SOLO en la cookie
//   HttpOnly `mdc_gc`. En la base de datos solo se guarda su SHA-256
//   (carts.guest_token_hash) — el token en claro nunca se persiste ni se
//   registra. El navegador no puede leerlo (HttpOnly) ni pasarlo.

// Nombre corto y opaco (no revela su propósito). HttpOnly + SameSite=Lax +
// Secure en producción + Path=/ + 90 días (rolling: se refresca en cada
// mutación de invitado).
export const GUEST_CART_COOKIE = 'mdc_gc'
const GUEST_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90 // 90 días

function guestCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
  }
}

export function hashGuestToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex')
}

async function getSessionUserId(): Promise<string | null> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

// Lee el token de invitado en claro de la cookie, sin crearlo.
async function readGuestTokenRaw(): Promise<string | null> {
  const store = await cookies()
  return store.get(GUEST_CART_COOKIE)?.value ?? null
}

// Lee el token de invitado; si no existe, genera uno nuevo (256 bits) y lo
// escribe en la cookie. Refresca el TTL en cada llamada (rolling 90d).
// Devuelve null si el token no existía y no se pudo persistir la cookie
// (contexto sin escritura de headers) — así no se crea un carrito servidor
// que luego sería inalcanzable.
async function getOrCreateGuestTokenRaw(): Promise<string | null> {
  const store = await cookies()
  const existing = store.get(GUEST_CART_COOKIE)?.value

  if (existing) {
    try {
      store.set(GUEST_CART_COOKIE, existing, guestCookieOptions())
    } catch {
      // Roll de TTL best-effort: si no se puede escribir, el token vigente
      // sigue sirviendo igual.
    }
    return existing
  }

  const raw = randomBytes(32).toString('base64url')
  try {
    store.set(GUEST_CART_COOKIE, raw, guestCookieOptions())
  } catch {
    return null
  }
  return raw
}

export async function clearGuestToken(): Promise<void> {
  const store = await cookies()
  try {
    store.delete(GUEST_CART_COOKIE)
  } catch {
    // best-effort
  }
}

export type CartIdentity =
  | { profileId: string; guestTokenHash: null }
  | { profileId: null; guestTokenHash: string }

// Identidad para una MUTACIÓN: si hay sesión, el usuario; si no, el token
// de invitado (creándolo/refrescándolo). null si es invitado y no se pudo
// establecer la cookie -> el llamador debe tratar la sincronización como
// no-op.
export async function resolveCartWriteIdentity(): Promise<CartIdentity | null> {
  const userId = await getSessionUserId()
  if (userId) return { profileId: userId, guestTokenHash: null }

  const raw = await getOrCreateGuestTokenRaw()
  if (!raw) return null
  return { profileId: null, guestTokenHash: hashGuestToken(raw) }
}

// Identidad para una LECTURA: nunca crea la cookie. null si no hay ni
// sesión ni cookie de invitado.
export async function resolveCartReadIdentity(): Promise<CartIdentity | null> {
  const userId = await getSessionUserId()
  if (userId) return { profileId: userId, guestTokenHash: null }

  const raw = await readGuestTokenRaw()
  if (!raw) return null
  return { profileId: null, guestTokenHash: hashGuestToken(raw) }
}

// Identidad para el MERGE al iniciar sesión: requiere sesión activa Y una
// cookie de invitado preexistente. null si falta cualquiera de las dos
// (no hay nada que fusionar).
export async function resolveMergeIdentity(): Promise<{ profileId: string; guestTokenHash: string } | null> {
  const userId = await getSessionUserId()
  if (!userId) return null

  const raw = await readGuestTokenRaw()
  if (!raw) return null

  return { profileId: userId, guestTokenHash: hashGuestToken(raw) }
}
