import { NextResponse } from 'next/server'
import { after } from 'next/server'
import { verifyWompiEventChecksum, type WompiEventPayload, type WompiTransaction } from '@/lib/payments/wompi_client'
import { processWompiTransactionUpdate } from '@/lib/payments/wompi_payment_service'

// Endpoint de eventos de Wompi — configurar en el dashboard de Wompi como
// la URL de eventos (ver documentación del proyecto). Fuente de verdad
// real del pago (a diferencia de la página de retorno, que solo informa
// al cliente): un pedido de Madcarmo se crea/confirma únicamente cuando un
// evento válido reporta APPROVED.
//
// No requiere sesión de Madcarmo (Wompi llama este endpoint desde su
// propio servidor, sin cookies de usuario) pero SÍ verifica
// criptográficamente que el evento viene de Wompi (checksum SHA256 con
// WOMPI_EVENTS_SECRET, ver lib/payments/wompi_client.ts) antes de
// procesar nada — nadie más puede usar este endpoint para marcar un pago
// como aprobado.
export async function POST(request: Request) {
  let payload: WompiEventPayload

  try {
    payload = (await request.json()) as WompiEventPayload
  } catch {
    return NextResponse.json({ error: 'Payload inválido' }, { status: 400 })
  }

  if (!verifyWompiEventChecksum(payload)) {
    console.error('Evento de Wompi con checksum inválido, descartado', { event: payload?.event })
    return NextResponse.json({ error: 'Checksum inválido' }, { status: 400 })
  }

  const transaction = payload.data?.transaction as WompiTransaction | undefined

  // Otros tipos de evento (ej. relacionados a nequi_token) no traen
  // transaction — se reconoce el evento sin procesar nada.
  if (!transaction?.reference) {
    return NextResponse.json({ received: true })
  }

  // No bloquea la respuesta a Wompi (que espera 200 rápido, ver
  // requisito 12 de la documentación oficial: "responder correctamente").
  // processWompiTransactionUpdate ya es idempotente ante reintentos.
  after(async () => {
    try {
      await processWompiTransactionUpdate(transaction)
    } catch (err) {
      console.error(`Error procesando el evento de Wompi para la referencia ${transaction.reference}:`, err)
    }
  })

  return NextResponse.json({ received: true })
}
