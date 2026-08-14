import type { Metadata } from 'next'
import NewsletterUnsubscribeClient from '@/components/newsletter/NewsletterUnsubscribeClient'

export const metadata: Metadata = {
  title: 'Desuscribirme del Newsletter',
}

type PageProps = {
  searchParams: Promise<{ token?: string }>
}

// Página pública (no requiere sesión) a la que apunta "Desuscribirme" al pie
// de los correos del Newsletter. El procesamiento real del token es una
// mutación y corre en una Server Action (ver NewsletterUnsubscribeClient),
// no acá — este Server Component solo resuelve el ?token= de la URL.
export default async function NewsletterDesuscribirPage({ searchParams }: PageProps) {
  const { token } = await searchParams

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-6">
      <div className="bg-white dark:bg-gray-900 p-8 sm:p-10 rounded-2xl shadow-sm w-full max-w-md">
        <NewsletterUnsubscribeClient token={token ?? null} />
      </div>
    </div>
  )
}
