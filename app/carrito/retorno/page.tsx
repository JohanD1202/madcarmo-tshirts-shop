import { getWompiReturnStatusAction } from '@/lib/actions/wompi_payment_actions'
import CheckoutSuccess, { type CheckoutResultStatus } from '@/components/checkout/CheckoutSuccess'

// URL de retorno configurada en Wompi (ver
// lib/actions/wompi_payment_actions.ts → startWompiPaymentAction, que
// arma esta URL con ?ref=<nuestra referencia>). Wompi agrega su propio
// ?id=<transaction id> al volver.
//
// IMPORTANTE: esta página NUNCA es la fuente de verdad de si el pedido se
// creó — solo consulta el estado real (getWompiReturnStatusAction, que a
// su vez puede verificar en vivo contra la API de Wompi y finalizar el
// intento si el webhook todavía no llegó). Si el cliente cierra la
// ventana antes de volver acá, el webhook de eventos igual completa el
// pedido — ver app/api/payments/wompi/events/route.ts.
function mapStatus(status: string | undefined): CheckoutResultStatus {
  switch (status) {
    case 'approved':
      return 'approved'
    case 'pending':
      return 'pending'
    // Rechazo REAL de Wompi (Wompi decidió que no): el cobro no ocurrió.
    case 'declined':
    case 'voided':
      return 'declined'
    // 'error' = fallo técnico interno DESPUÉS de que Wompi pudo haber
    // aprobado el cobro; 'stock_conflict' = Wompi aprobó pero la reserva de
    // stock ya no era válida (el cobro sí ocurrió). En ninguno de los dos
    // se debe decir "tu pago fue rechazado": el pedido queda trazable en
    // payment_attempts (con last_error) y se resuelve/contacta manualmente.
    // 'error' además es reintentable (getWompiReturnStatusAction lo
    // reintenta contra Wompi antes de llegar acá).
    case 'error':
    case 'stock_conflict':
      return 'unknown'
    default:
      return 'unknown'
  }
}

export default async function CarritoRetornoPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; id?: string }>
}) {
  const { ref, id } = await searchParams

  if (!ref) {
    return <CheckoutSuccess status="unknown" orderReference={null} />
  }

  const result = await getWompiReturnStatusAction(ref, id)

  return <CheckoutSuccess status={mapStatus(result?.status)} orderReference={result?.order_reference ?? null} />
}
