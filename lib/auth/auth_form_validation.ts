// Reglas y mensajes compartidos entre app/login/page.tsx (inicio de
// sesión) y app/registro/page.tsx (creación de cuenta) — ambos formularios
// piden email/password y traducen los mismos errores de Supabase Auth, así
// que viven en un solo lugar en vez de duplicarse.
export function validateEmail(email: string): string | null {
  if (!email) return 'El email es requerido'
  if (!/\S+@\S+\.\S+/.test(email)) return 'El email no es válido'
  return null
}

// Solo para Login: el usuario introduce una contraseña ya existente, no
// una nueva, así que aquí NO aplican los requisitos de
// lib/auth/password_rules.ts (esos son exclusivamente para crear/definir
// contraseña).
export function validateEmailPassword(email: string, password: string): string | null {
  const emailError = validateEmail(email)
  if (emailError) return emailError
  if (!password) return 'La contraseña es requerida'
  if (password.length < 8) return 'La contraseña debe tener mínimo 8 caracteres'
  return null
}

export function translateAuthError(message: string): string {
  if (message.includes('Invalid login credentials')) return 'Email o contraseña incorrectos'
  if (message.includes('Email not confirmed')) return 'Confirma tu email antes de iniciar sesión'
  if (message.includes('User already registered')) return 'Este email ya está registrado'
  if (message.includes('Password should be at least')) return 'La contraseña debe tener mínimo 8 caracteres'
  return 'Ocurrió un error, intenta de nuevo'
}
