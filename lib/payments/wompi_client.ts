import { createHash, timingSafeEqual } from 'crypto'

// SOLO SERVIDOR: lee WOMPI_INTEGRITY_SECRET/WOMPI_EVENTS_SECRET (privados,
// nunca deben llegar al navegador — ver requisito "nunca exponer una clave
// privada de Wompi al cliente"). Nunca importar este módulo desde un
// componente 'use client'; el checkout llega acá únicamente a través de
// lib/actions/wompi_payment_actions.ts (Server Action) y de las rutas de
// servidor (webhook / página de retorno).

function getPublicKey(): string {
  const key = process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY
  if (!key) throw new Error('Falta configurar NEXT_PUBLIC_WOMPI_PUBLIC_KEY')
  return key
}

function getIntegritySecret(): string {
  const secret = process.env.WOMPI_INTEGRITY_SECRET
  if (!secret) throw new Error('Falta configurar WOMPI_INTEGRITY_SECRET')
  return secret
}

function getEventsSecret(): string {
  const secret = process.env.WOMPI_EVENTS_SECRET
  if (!secret) throw new Error('Falta configurar WOMPI_EVENTS_SECRET')
  return secret
}

// Sandbox vs producción se deriva del prefijo de la public key
// (pub_test_/pub_prod_, ver docs.wompi.co/docs/colombia/widget-checkout-web)
// en vez de una variable de entorno aparte: así no hay forma de que la URL
// de la API y las llaves configuradas queden desincronizadas entre sí, y
// pasar a producción es solo cambiar las 3 variables de Wompi, sin tocar
// código (ver requisito 5).
function getApiBaseUrl(): string {
  return getPublicKey().startsWith('pub_prod_') ? 'https://production.wompi.co/v1' : 'https://sandbox.wompi.co/v1'
}

// Mismo dominio de Web Checkout para sandbox y producción — solo cambia la
// public key enviada como parámetro.
const WOMPI_CHECKOUT_URL = 'https://checkout.wompi.co/p/'

// Fórmula documentada en docs.wompi.co/docs/colombia/widget-checkout-web:
// SHA256("<reference><amountInCents><currency><secret>"). Se calcula
// siempre en servidor: es lo que le impide a un cliente manipular el monto
// desde DevTools y que Wompi igual acepte el pago (ver requisito 12).
export function buildIntegritySignature(reference: string, amountInCents: number, currency: string): string {
  const raw = `${reference}${amountInCents}${currency}${getIntegritySecret()}`
  return createHash('sha256').update(raw).digest('hex')
}

export type BuildWompiCheckoutUrlParams = {
  reference: string
  amountInCents: number
  currency: string
  redirectUrl: string
  customerEmail?: string
}

// Arma la URL de Web Checkout (flujo de redirect recomendado oficialmente
// para e-commerce, ver docs.wompi.co/docs/colombia/widget-checkout-web) —
// un GET con los parámetros como query string es equivalente al `<form
// method="GET">` que documenta Wompi.
export function buildWompiCheckoutUrl(params: BuildWompiCheckoutUrlParams): string {
  const signature = buildIntegritySignature(params.reference, params.amountInCents, params.currency)

  const query = new URLSearchParams({
    'public-key': getPublicKey(),
    currency: params.currency,
    'amount-in-cents': String(params.amountInCents),
    reference: params.reference,
    'signature:integrity': signature,
    'redirect-url': params.redirectUrl,
  })

  if (params.customerEmail) {
    query.set('customer-data:email', params.customerEmail)
  }

  return `${WOMPI_CHECKOUT_URL}?${query.toString()}`
}

// ---- Verificación de eventos (webhook) ----

export type WompiEventSignature = { properties: string[]; checksum: string }

export type WompiEventPayload = {
  event: string
  data: { transaction: Record<string, unknown> }
  environment: 'test' | 'prod'
  signature: WompiEventSignature
  timestamp: number
  sent_at: string
}

function readPropertyPath(data: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => {
    if (value && typeof value === 'object' && key in (value as Record<string, unknown>)) {
      return (value as Record<string, unknown>)[key]
    }
    return undefined
  }, data)
}

// Algoritmo documentado en docs.wompi.co/docs/colombia/eventos: concatenar
// los valores de signature.properties (en el orden del array, resueltos
// como rutas tipo "transaction.id" dentro de `data`), agregar el timestamp
// del evento, agregar el secreto de eventos, y hashear todo con SHA256.
// signature.properties varía por tipo de evento — nunca se asumen rutas
// fijas, se leen dinámicamente del propio payload, tal como pide la
// documentación.
export function verifyWompiEventChecksum(payload: WompiEventPayload): boolean {
  if (!payload?.signature?.properties?.length || !payload.signature.checksum) return false

  const concatenatedValues = payload.signature.properties
    .map((path) => readPropertyPath(payload.data as unknown as Record<string, unknown>, path))
    .map((value) => String(value ?? ''))
    .join('')

  const raw = `${concatenatedValues}${payload.timestamp}${getEventsSecret()}`
  const expected = createHash('sha256').update(raw).digest('hex').toUpperCase()
  const received = payload.signature.checksum.toUpperCase()

  // Comparación en tiempo constante: un === directo sobre el checksum
  // filtraría, por temporización, cuántos caracteres iniciales coinciden,
  // en un endpoint público sin autenticación (cualquiera puede llamarlo,
  // ver app/api/payments/wompi/events/route.ts). timingSafeEqual exige
  // igual longitud primero (si no, ni siquiera son el mismo checksum).
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const receivedBuffer = Buffer.from(received, 'utf8')

  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer)
}

// ---- Consulta activa de una transacción ----
// Usada como respaldo desde la página de retorno (nunca como fuente de
// verdad por sí sola desde el navegador — la consulta la hace el
// servidor) y para no depender únicamente del webhook async.

export type WompiTransactionStatus = 'APPROVED' | 'DECLINED' | 'PENDING' | 'VOIDED' | 'ERROR'

export type WompiTransaction = {
  id: string
  status: WompiTransactionStatus
  amount_in_cents: number
  reference: string
  currency: string
  payment_method_type?: string
}

// GET público (sin autenticación) al endpoint de transacciones de Wompi —
// mismo endpoint que Wompi documenta para consultar el resultado tras el
// redirect (`?id=...`).
export async function fetchWompiTransaction(transactionId: string): Promise<WompiTransaction | null> {
  const response = await fetch(`${getApiBaseUrl()}/transactions/${transactionId}`, { cache: 'no-store' })
  if (!response.ok) return null

  const body = (await response.json()) as { data?: WompiTransaction }
  return body.data ?? null
}
