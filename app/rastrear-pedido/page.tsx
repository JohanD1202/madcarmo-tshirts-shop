import type { Metadata } from 'next'
import RastrearPedidoForm from '@/components/storefront/RastrearPedidoForm'
import OrderTrackingResult from '@/components/storefront/OrderTrackingResult'
import { getOrderTracking } from '@/lib/services/orders_service'
import { ORDER_REFERENCE_PATTERN, ORDER_REFERENCE_INVALID_FORMAT_ERROR } from '@/lib/constants/order_reference'
import type { PublicOrderDetail } from '@/types/database'

export const metadata: Metadata = {
  title: 'Rastrear pedido',
  description: 'Consulta el estado de tu pedido en Madcarmo.',
}

const UNEXPECTED_ERROR_MESSAGE = 'Ocurrió un error al consultar el pedido. Intenta nuevamente.'
const NOT_FOUND_MESSAGE = 'No encontramos un pedido con esa referencia.'

type TrackingResult =
  | { kind: 'found'; order: PublicOrderDetail }
  | { kind: 'not_found' }
  | { kind: 'invalid_format' }
  | { kind: 'error' }
  | null

// Búsqueda resuelta server-side a partir del query param `ref` (mismo
// patrón que /admin/pedidos con `q`/`status`): evita fetch propio en el
// cliente y mantiene la consulta a Supabase fuera de cualquier componente
// React (ver getOrderTracking). `invalid_format` solo puede ocurrir si
// alguien edita el query param a mano — RastrearPedidoForm ya valida antes
// de navegar.
async function resolveTracking(rawRef: string): Promise<TrackingResult> {
  const reference = rawRef.trim()
  if (!reference) return null

  if (!ORDER_REFERENCE_PATTERN.test(reference)) {
    return { kind: 'invalid_format' }
  }

  try {
    const order = await getOrderTracking(reference)
    return order ? { kind: 'found', order } : { kind: 'not_found' }
  } catch {
    // No se propaga el error real (ver AppError en handleError): un
    // visitante público nunca debe ver detalles internos de Postgres/
    // Supabase, solo un mensaje genérico.
    return { kind: 'error' }
  }
}

const STEPS = [
  {
    title: 'Inicia sesión',
    text: 'Elige el método preferido para iniciar sesión.',
  },
  {
    title: 'Buscar pedido',
    text: 'Una vez hayas iniciado sesión, ve a la opción «Mi cuenta» y selecciona «Pedidos».',
  },
  {
    title: 'Número de pedido',
    text: 'En la sección «Pedidos» busca el pedido que deseas rastrear. Allí encontrarás un número con un formato similar a ORD-000001.',
  },
  {
    title: 'Consulta el pedido',
    text: 'Una vez encuentres el número de pedido, cópialo y pégalo en el campo superior de esta página. Luego haz clic en «Consultar pedido» para ver el estado de tu pedido.',
  },
]

export default async function RastrearPedidoPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const rawRef = typeof sp.ref === 'string' ? sp.ref : ''
  const result = await resolveTracking(rawRef)

  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-8 text-center">Ingresa tu número de pedido</h1>

      <RastrearPedidoForm initialReference={rawRef} />

      {result && result.kind !== 'found' && (
        <p className="text-red-500 text-sm mt-3 bg-red-50 p-3 rounded-lg">
          {result.kind === 'not_found' && NOT_FOUND_MESSAGE}
          {result.kind === 'invalid_format' && ORDER_REFERENCE_INVALID_FORMAT_ERROR}
          {result.kind === 'error' && UNEXPECTED_ERROR_MESSAGE}
        </p>
      )}

      {result?.kind === 'found' && (
        <div className="mt-10">
          <OrderTrackingResult order={result.order} />
        </div>
      )}

      <div className="mt-16">
        <h2 className="text-xl font-semibold mb-6">¿Cómo encuentro mi número de pedido?</h2>

        <ol className="flex flex-col gap-6">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <div className="shrink-0 w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm font-medium">
                {index + 1}
              </div>
              <div>
                <p className="font-medium mb-1">{step.title}</p>
                <p className="text-sm text-gray-600 leading-relaxed">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
