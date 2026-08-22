// Mensajes/parsing compartidos entre los flujos de código de 6 dígitos que
// necesitan tratamiento especial en la UI (Registro y Mi Cuenta ->
// Autenticación -> Cambiar Correo) — en un solo lugar para que el texto
// exacto nunca quede desincronizado entre el servidor que lo genera y los
// componentes que lo detectan/renderizan.

// Debe coincidir EXACTAMENTE con el mensaje que arman
// account_signup_actions.ts / account_auth_actions.ts cuando el correo ya
// pertenece a otra cuenta — la UI compara contra este string para decidir
// si renderiza el enlace "Inicia Sesión" en negrilla/subrayado en vez del
// texto plano.
export const ALREADY_REGISTERED_ERROR = 'Este correo ya está registrado, Inicia Sesión.'

// El servidor (ver issuePasswordVerificationCode en
// account_verification_service.ts) arma el mensaje de cooldown con el
// tiempo real restante, ej. "Espera 47 segundos antes de solicitar un
// nuevo código." — esta función lo detecta y extrae ese número para que la
// UI pueda mostrar una cuenta regresiva real en vez de un texto fijo.
// Devuelve null si el mensaje no es uno de cooldown.
const COOLDOWN_MESSAGE_PATTERN = /^Espera (\d+) segundos? antes de solicitar un nuevo código\.$/

export function parseCooldownSeconds(message: string): number | null {
  const match = COOLDOWN_MESSAGE_PATTERN.exec(message)
  return match ? Number(match[1]) : null
}
