import type { Metadata } from 'next'
import HelpCenterView from '@/components/help/HelpCenterView'
import { getCurrentUser } from '@/lib/auth/get_current_user'

export const metadata: Metadata = {
  title: 'Centro de Ayuda',
  description:
    'Encuentra ayuda sobre tus pedidos, devoluciones, guía de tallas, rastreo y tu cuenta en Madcarmo.',
}

export default async function CentroDeAyudaPage() {
  // Solo para decidir si las cards que llevan a /mi-cuenta/* navegan directo
  // o pasan primero por /login conservando el destino (?next=). La
  // autorización real la sigue haciendo proxy.ts sobre /mi-cuenta.
  const user = await getCurrentUser()

  return <HelpCenterView isAuthenticated={Boolean(user)} />
}
