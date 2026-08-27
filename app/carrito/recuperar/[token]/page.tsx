import type { Metadata } from 'next'
import Link from 'next/link'
import { consumeRecoveryToken, buildRecoveredCart } from '@/lib/services/checkout_recovery_service'
import RecoverCartClient from './RecoverCartClient'

export const metadata: Metadata = {
  title: 'Recuperar tu carrito',
  robots: { index: false, follow: false },
}

// Node runtime: usa el cliente service_role para validar el token.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type PageProps = {
  params: Promise<{ token: string }>
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-6 py-16">
      <div className="bg-white dark:bg-gray-900 p-8 sm:p-10 rounded-2xl shadow-sm w-full max-w-md text-center">
        {children}
      </div>
    </div>
  )
}

const INVALID_COPY: Record<'invalid' | 'expired' | 'revoked', { title: string; body: string }> = {
  invalid: {
    title: 'Enlace no válido',
    body: 'Este enlace de recuperación no existe o ya no es válido. Puedes volver a la tienda y armar tu carrito de nuevo.',
  },
  expired: {
    title: 'El enlace expiró',
    body: 'Este enlace de recuperación de carrito ya venció. Vuelve a la tienda para armar tu pedido de nuevo.',
  },
  revoked: {
    title: 'Enlace desactivado',
    body: 'Este enlace de recuperación fue desactivado. Vuelve a la tienda para armar tu pedido de nuevo.',
  },
}

// Página pública (no requiere sesión) a la que apunta el botón "FINALIZAR
// PEDIDO" del correo de carrito abandonado de MailerLite. Este Server
// Component valida el token y prepara el snapshot; RecoverCartClient
// reconstruye el carrito en el navegador y lleva a /carrito. NUNCA se crea
// un pedido acá — el cliente vuelve a pasar por el pago, con precios y
// stock recalculados por el checkout (prepare_wompi_payment / refreshStock).
export default async function RecuperarCarritoPage({ params }: PageProps) {
  const { token } = await params
  const result = await consumeRecoveryToken(token)

  if (result.status !== 'valid') {
    const copy = INVALID_COPY[result.status] ?? INVALID_COPY.invalid
    return (
      <Shell>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-50">{copy.title}</h1>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{copy.body}</p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-gray-900 dark:bg-gray-50 px-5 py-2.5 text-sm font-medium text-white dark:text-gray-900"
        >
          Ir a la tienda
        </Link>
      </Shell>
    )
  }

  const recovered = await buildRecoveredCart(result.payload)

  if (recovered.items.length === 0) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-50">Ese carrito ya no está disponible</h1>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
          Los productos de este carrito ya no están disponibles en la tienda. Vuelve a la tienda para ver lo que hay ahora.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-gray-900 dark:bg-gray-50 px-5 py-2.5 text-sm font-medium text-white dark:text-gray-900"
        >
          Ir a la tienda
        </Link>
      </Shell>
    )
  }

  return (
    <Shell>
      <RecoverCartClient
        items={recovered.items}
        removedNames={recovered.removedNames}
        totals={recovered.totals}
      />
    </Shell>
  )
}
