import { getCurrentUser } from '@/lib/auth/get_current_user'
import AuthenticationSection from '@/components/account/AuthenticationSection'

export default async function AutenticacionPage() {
  // Cacheada por request (ver get_current_user.ts): reutiliza el mismo
  // auth.getUser() ya resuelto por el layout raíz y app/mi-cuenta/layout.tsx.
  const user = await getCurrentUser()
  if (!user) return null

  // ADVERTENCIA — hasPassword es SOLO un indicador visual (qué texto/botón
  // mostrar). NUNCA se usa (acá ni en ningún otro lugar) para autorización,
  // RLS, permisos, ni para decidir si una contraseña es válida — esa
  // verificación real ocurre exclusivamente dentro de Supabase Auth cuando
  // se llama signInWithPassword/updateUser, contra auth.users.encrypted_password
  // (una columna interna de GoTrue que ningún SDK, ni siquiera con
  // service_role, expone como campo legible). No existe hoy una fuente de
  // verdad consultable desde nuestro código para "¿este usuario tiene
  // contraseña?"; user.identities debería ser esa señal, pero es una señal
  // incompleta:
  //   - Confirmado (supabase/auth#2085, #2320): un usuario que entra
  //     únicamente con Google y llama updateUser({ password }) SÍ queda
  //     con la contraseña funcional (mismo user.id — no crea cuenta
  //     nueva — y signInWithPassword({email, password}) funciona después,
  //     confirmado por reportes de terceros contra la API real), pero
  //     Supabase NO agrega la fila 'email' a auth.identities. Es un bug
  //     de linking, no de autenticación.
  // Por eso: user.identities sigue siendo la señal correcta para cuentas
  // que se registraron directamente con email/password (si empezaron así,
  // sí van a tener ese identity). user_metadata.has_password es un
  // segundo indicador, auto-reportado por nuestro propio flujo justo
  // después de un updateUser({password}) exitoso (ver
  // account_auth_actions.ts), que cubre el hueco de arriba SOLO para
  // mostrar el mensaje/botón correcto en esta pantalla. Al ser
  // user_metadata (no app_metadata), es escribible por el propio usuario
  // desde el cliente — pero eso es inocuo acá precisamente porque nunca se
  // usa para nada más que este texto.
  const hasPassword =
    (user.identities ?? []).some((identity) => identity.provider === 'email') || user.user_metadata?.has_password === true

  return <AuthenticationSection hasPassword={hasPassword} email={user.email ?? ''} />
}
