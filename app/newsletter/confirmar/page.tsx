import type { Metadata } from 'next'
import NewsletterConfirmClient from '@/components/newsletter/NewsletterConfirmClient'

export const metadata: Metadata = {
  title: 'Confirma tu suscripción',
}

type PageProps = {
  searchParams: Promise<{ token?: string }>
}

// Página pública (no requiere sesión) a la que apunta el botón "CONFIRMAR MI
// SUSCRIPCIÓN" del correo del Newsletter. El procesamiento real del token es
// una mutación y corre en una Server Action (ver NewsletterConfirmClient),
// no acá — este Server Component solo resuelve el ?token= de la URL.
export default async function NewsletterConfirmarPage({ searchParams }: PageProps) {
  const { token } = await searchParams

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-6">
      <div className="bg-white dark:bg-gray-900 p-8 sm:p-10 rounded-2xl shadow-sm w-full max-w-md">
        <NewsletterConfirmClient token={token ?? null} />
      </div>
    </div>
  )
}
