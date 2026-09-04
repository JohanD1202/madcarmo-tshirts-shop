import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

// ============================================================
// Rate limiting distribuido — SOLO SERVIDOR
// ============================================================
// Respaldado por Postgres (RPC public.rate_limit_hit, ver
// 20261013000200_security_phase1_h3_rate_limit.sql). NO usa memoria de
// proceso: en Vercel serverless hay múltiples instancias y la memoria no se
// comparte. Una sola fuente (la BD ya compartida) = límite real.
//
// Se invoca con el cliente `service_role` (createAdminClient) porque
// rate_limit_hit tiene EXECUTE solo para ese rol. La service_role key nunca
// llega al navegador (lib/supabase/admin.ts).
//
// Uso desde una Server Action:
//   const rl = await withIpRateLimit('track-order', 10, 600)
//   if (!rl.allowed) return { error: RATE_LIMITED_MESSAGE }

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number }

// Mensaje genérico para el usuario cuando se supera el límite. No revela
// el límite exacto ni por qué se bloqueó.
export const RATE_LIMITED_MESSAGE =
  'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.'

// Mejor esfuerzo para identificar al cliente. En Vercel, `x-forwarded-for`
// lo pone la plataforma (el primer valor es la IP real del cliente). Nunca
// se confía en él para nada de seguridad fuerte — solo para agrupar
// peticiones de rate limiting; el peor caso de una IP falsificada es que
// ese atacante comparta cubo con otros detrás del mismo valor.
export async function getClientIp(): Promise<string> {
  try {
    const h = await headers()
    const xff = h.get('x-forwarded-for')
    if (xff) {
      const first = xff.split(',')[0]?.trim()
      if (first) return first
    }
    return h.get('x-real-ip')?.trim() || 'unknown'
  } catch {
    // Fuera de contexto de request (no debería pasar en una Server Action).
    return 'unknown'
  }
}

// Registra un golpe para `key` y devuelve si está permitido.
//
// failOpen (default true): si la RPC de rate limiting falla (BD caída, RPC
// no aplicada todavía, timeout), se PERMITE la petición y se registra el
// error. Motivo: el rate limiter no debe convertirse en un punto único de
// caída que tumbe el checkout / el rastreo. Cuando la BD está caída, las
// operaciones que estos endpoints protegen (prepare_wompi_payment,
// get_order_tracking, ...) también fallan por su cuenta, así que "fail
// open" aquí no crea un hueco nuevo. Los call sites de autenticación (si
// se añaden) deberían pasar failOpen:false.
export async function checkRateLimit(opts: {
  key: string
  max: number
  windowSeconds: number
  failOpen?: boolean
}): Promise<RateLimitResult> {
  const failOpen = opts.failOpen ?? true
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .rpc('rate_limit_hit', {
        p_key: opts.key,
        p_max: opts.max,
        p_window_seconds: opts.windowSeconds,
      })
      .single()

    if (error || !data) {
      console.error('[rate-limit] rate_limit_hit falló:', error?.message ?? 'sin datos')
      return { allowed: failOpen, retryAfterSeconds: failOpen ? 0 : opts.windowSeconds }
    }

    const row = data as { allowed: boolean; retry_after_seconds: number | null }
    return {
      allowed: Boolean(row.allowed),
      retryAfterSeconds: row.retry_after_seconds ?? 0,
    }
  } catch (err) {
    console.error('[rate-limit] error inesperado:', err)
    return { allowed: failOpen, retryAfterSeconds: failOpen ? 0 : opts.windowSeconds }
  }
}

// Azúcar: aplica el límite por IP del cliente. `name` es el prefijo del
// bucket (un endpoint lógico); la key final es `name:ip`.
export async function withIpRateLimit(
  name: string,
  max: number,
  windowSeconds: number,
  opts: { failOpen?: boolean } = {}
): Promise<RateLimitResult> {
  const ip = await getClientIp()
  return checkRateLimit({ key: `${name}:${ip}`, max, windowSeconds, failOpen: opts.failOpen })
}
