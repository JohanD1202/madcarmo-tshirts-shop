import { createSign } from 'node:crypto'

// SOLO SERVIDOR. Cliente de bajo nivel de la Google Analytics Data API
// (GA4) — LEE informes agregados de la propiedad GA4 para el panel
// Admin → Analytics. Nada que ver con el envío de eventos: eso vive en
// lib/analytics/ga4_dataclayer.ts (dataLayer/GTM) y
// lib/analytics/ga4_measurement_protocol_client.ts (Measurement Protocol,
// `purchase`) y NO se toca desde aquí.
//
// Mismo criterio que el resto de integraciones del proyecto (Wompi,
// Measurement Protocol, MailerLite): `fetch` nativo + `node:crypto`, sin
// añadir @google-analytics/data ni google-auth-library. El único trabajo
// extra frente a Measurement Protocol es firmar un JWT de cuenta de
// servicio y canjearlo por un access token OAuth2 (~40 líneas), cacheado
// en memoria del proceso.
//
// SECRETOS: GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (y en menor medida el email
// y el property id) se leen de env server-only y NUNCA se devuelven, ni se
// registran en logs, ni se incluyen en un error propagado al caller. Los
// mensajes de Ga4DataApiError son genéricos (código HTTP, "timeout", …).

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const DATA_API_BASE = 'https://analyticsdata.googleapis.com/v1beta'
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const REQUEST_TIMEOUT_MS = 12_000

type Ga4DataApiConfig = {
  propertyId: string
  clientEmail: string
  privateKey: string
}

// Property ID = número (NO el Measurement ID G-31S000HRP4). Si falta
// cualquiera de las 3 variables, o el property id no es numérico, la
// integración se considera "sin configurar" y el servicio de Analytics
// devuelve un estado limpio en vez de intentar la llamada.
function readGa4DataApiConfig(): Ga4DataApiConfig | null {
  const propertyId = process.env.GA4_PROPERTY_ID?.trim()
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()
  // Vercel guarda la clave con "\n" escapados; en local puede tener saltos
  // reales — se aceptan ambos.
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n').trim()

  if (!propertyId || !/^\d+$/.test(propertyId) || !clientEmail || !privateKey) return null

  return { propertyId, clientEmail, privateKey }
}

export function isGa4DataApiConfigured(): boolean {
  return readGa4DataApiConfig() !== null
}

export class Ga4DataApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'Ga4DataApiError'
  }
}

// ---- Access token (cuenta de servicio → JWT RS256 → OAuth2) ----

let cachedToken: { value: string; expiresAt: number } | null = null

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    throw new Ga4DataApiError(aborted ? 'GA4 Data API: timeout' : 'GA4 Data API: no accesible')
  } finally {
    clearTimeout(timer)
  }
}

async function getAccessToken(config: Ga4DataApiConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.expiresAt > now + 60) return cachedToken.value

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = base64url(
    JSON.stringify({ iss: config.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })
  )
  const signingInput = `${header}.${claim}`

  let signature: string
  try {
    const signer = createSign('RSA-SHA256')
    signer.update(signingInput)
    signer.end()
    signature = signer.sign(config.privateKey).toString('base64url')
  } catch {
    // Clave privada mal formada / no es una clave RSA válida.
    throw new Ga4DataApiError('GA4 Data API: credencial de servicio inválida')
  }

  const res = await fetchWithTimeout(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }),
  })

  if (!res.ok) throw new Ga4DataApiError(`GA4 Data API: canje de token falló (${res.status})`)

  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!json?.access_token) throw new Ga4DataApiError('GA4 Data API: canje de token sin access_token')

  cachedToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) }
  return cachedToken.value
}

// ---- Forma (subconjunto usado) de las peticiones/respuestas de runReport ----

export type Ga4DateRange = { startDate: string; endDate: string }

export type Ga4ReportRequest = {
  dateRanges: Ga4DateRange[]
  dimensions?: { name: string }[]
  metrics: { name: string }[]
  dimensionFilter?: Record<string, unknown>
  orderBys?: Record<string, unknown>[]
  limit?: number
  keepEmptyRows?: boolean
}

export type Ga4Row = {
  dimensionValues?: { value?: string }[]
  metricValues?: { value?: string }[]
}

export type Ga4Report = {
  dimensionHeaders?: { name: string }[]
  metricHeaders?: { name: string; type?: string }[]
  rows?: Ga4Row[]
  rowCount?: number
}

// Una sola llamada HTTP para el conjunto controlado de informes del
// dashboard (batchRunReports admite hasta 5). El caller (lib/services/
// admin_analytics_service.ts) arma exactamente los informes que necesita.
export async function batchRunGa4Reports(requests: Ga4ReportRequest[]): Promise<Ga4Report[]> {
  const config = readGa4DataApiConfig()
  if (!config) throw new Ga4DataApiError('GA4 Data API: sin configurar')

  const token = await getAccessToken(config)

  const res = await fetchWithTimeout(
    `${DATA_API_BASE}/properties/${config.propertyId}:batchRunReports`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ requests }),
    }
  )

  if (res.status === 401 || res.status === 403) {
    // Token vencido/rotado o la cuenta de servicio no tiene acceso a la
    // propiedad — invalida el token cacheado para el próximo intento.
    cachedToken = null
    throw new Ga4DataApiError(`GA4 Data API: acceso denegado (${res.status})`)
  }
  if (!res.ok) throw new Ga4DataApiError(`GA4 Data API: respondió ${res.status}`)

  const json = (await res.json().catch(() => null)) as { reports?: Ga4Report[] } | null
  return json?.reports ?? []
}

// SOLO PARA TESTS: limpia el token cacheado entre casos.
export function __resetGa4DataApiTokenForTests(): void {
  cachedToken = null
}
