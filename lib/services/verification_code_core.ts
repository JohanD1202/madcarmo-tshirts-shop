import { randomInt, createHash } from 'crypto'

// Extraído de account_verification_service.ts (el flujo original de
// "Definir contraseña" / "Olvidé mi contraseña") — algoritmo de código de 6
// dígitos (hash, expiración, cooldown, intentos) exclusivo de los flujos de
// autenticación (Registro, Olvidé mi contraseña, Definir contraseña). El
// Newsletter confirma por enlace de un solo clic, no por código, y tiene su
// propia generación/hash de token en
// lib/services/newsletter_confirmation_service.ts — sin depender de este
// archivo, para que un cambio acá nunca pueda afectar al Newsletter ni
// viceversa. account_verification_service.ts sigue siendo dueño de
// CODE_EXPIRATION_MINUTES/RESEND_COOLDOWN_SECONDS/MAX_ATTEMPTS a través de
// un re-export, así que ningún import existente se rompe.
export const CODE_EXPIRATION_MINUTES = 10
export const RESEND_COOLDOWN_SECONDS = 60
export const MAX_ATTEMPTS = 5

export function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex')
}

// crypto.randomInt (no Math.random): el código es un secreto de un solo
// uso, necesita el mismo nivel de aleatoriedad que cualquier token de
// sesión.
export function generateSixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}
