import { handleError } from '@/lib/errors/app_error'
import { getCurrentUser, getProfileByUserId } from '@/lib/auth/get_current_user'
import PersonalDataSection from '@/components/account/PersonalDataSection'
import { getNewsletterSubscriptionStatus } from '@/lib/services/newsletter_service'
import type { Profile } from '@/types/database'

export default async function MiCuentaPage() {
  // getCurrentUser()/getProfileByUserId() están cacheadas por request (ver
  // lib/auth/get_current_user.ts): el layout raíz y app/mi-cuenta/layout.tsx
  // ya piden lo mismo dentro de esta misma request — esta página reutiliza
  // ambos resultados en vez de repetir auth.getUser() y el SELECT a
  // profiles por tercera vez.
  const user = await getCurrentUser()
  if (!user) return null

  const { data, error } = await getProfileByUserId(user.id)
  handleError(error)

  // Estado inicial del checkbox "Quiero recibir el boletín..." (ver
  // NewsletterAccountSection.tsx) — resuelto server-side en cada carga de la
  // página, así que un refresh siempre refleja el estado real en base de
  // datos (nunca queda desincronizado por estado del cliente).
  const newsletterStatus = user.email ? await getNewsletterSubscriptionStatus(user.email) : null

  return <PersonalDataSection profile={data as Profile} email={user.email ?? ''} newsletterStatus={newsletterStatus} />
}
