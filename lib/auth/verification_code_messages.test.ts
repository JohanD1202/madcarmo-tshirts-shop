import { describe, expect, it } from 'vitest'
import { parseCooldownSeconds } from './verification_code_messages'

describe('parseCooldownSeconds', () => {
  it('extrae el número de segundos del mensaje real de cooldown', () => {
    expect(parseCooldownSeconds('Espera 47 segundos antes de solicitar un nuevo código.')).toBe(47)
  })

  it('soporta singular ("1 segundo")', () => {
    expect(parseCooldownSeconds('Espera 1 segundo antes de solicitar un nuevo código.')).toBe(1)
  })

  it('devuelve null para cualquier otro mensaje de error', () => {
    expect(parseCooldownSeconds('El código no es correcto.')).toBeNull()
    expect(parseCooldownSeconds('Este correo ya está registrado, Inicia Sesión.')).toBeNull()
    expect(parseCooldownSeconds('')).toBeNull()
  })
})
