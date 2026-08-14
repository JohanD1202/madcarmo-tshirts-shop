// Única fuente de verdad para las reglas de contraseña nueva (Registro,
// Definir/Cambiar contraseña en Mi Cuenta, y cualquier otro lugar donde el
// usuario defina una contraseña por primera vez). Se usa tanto en
// validación de servidor (account_auth_actions.ts) como en el checklist
// visual en vivo (PasswordRequirementsList) y la validación de cliente
// antes de enviar el formulario — así un cambio de requisito no puede
// quedar desincronizado entre lugares.
export const PASSWORD_MIN_LENGTH = 8

export type PasswordRequirement = {
  id: 'length' | 'uppercase' | 'number'
  label: string
  test: (password: string) => boolean
}

export const PASSWORD_REQUIREMENTS: PasswordRequirement[] = [
  { id: 'length', label: `Mínimo ${PASSWORD_MIN_LENGTH} caracteres`, test: (password) => password.length >= PASSWORD_MIN_LENGTH },
  { id: 'uppercase', label: 'Una letra mayúscula', test: (password) => /[A-Z]/.test(password) },
  { id: 'number', label: 'Un número', test: (password) => /[0-9]/.test(password) },
]

// Solo valida los requisitos de la contraseña en sí (sin campo de
// confirmación) — usado por Registro, que no pide "confirmar contraseña".
function validatePasswordRequirements(password: string): string | null {
  if (!password) return 'Ingresa una nueva contraseña.'
  if (password.length < PASSWORD_MIN_LENGTH) return 'La contraseña debe tener mínimo 8 caracteres.'
  if (!/[0-9]/.test(password)) return 'La contraseña debe contener al menos un número.'
  if (!/[A-Z]/.test(password)) return 'La contraseña debe contener al menos una letra mayúscula.'
  return null
}

// Mensajes de validateNewPassword agrupados por campo — usados por
// AuthenticationSection.tsx para mapear un error devuelto por el servidor
// (setAccountPasswordAction, que reutiliza esta misma función) al input
// bajo el que debe mostrarse, sin volver a escribir los mensajes en otro
// archivo. Deben coincidir textualmente con los que arma
// validatePasswordRequirements/validateNewPassword arriba.
export const PASSWORD_FIELD_ERRORS = new Set([
  'Ingresa una nueva contraseña.',
  'La contraseña debe tener mínimo 8 caracteres.',
  'La contraseña debe contener al menos un número.',
  'La contraseña debe contener al menos una letra mayúscula.',
])
export const CONFIRM_PASSWORD_FIELD_ERRORS = new Set(['Confirma tu contraseña.', 'Las contraseñas no coinciden.'])

export function validateNewPassword(password: string, confirmPassword: string): string | null {
  const requirementError = validatePasswordRequirements(password)
  if (requirementError) return requirementError
  if (!confirmPassword) return 'Confirma tu contraseña.'
  if (password !== confirmPassword) return 'Las contraseñas no coinciden.'
  return null
}

// Registro no pide "confirmar contraseña" — solo valida los requisitos.
export function validateNewPasswordNoConfirm(password: string): string | null {
  return validatePasswordRequirements(password)
}
