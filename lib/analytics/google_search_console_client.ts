import { createSign } from 'node:crypto'

// SOLO SERVIDOR. Cliente de bajo nivel de la Google Search Console API
// (Search Analytics) — LEE métricas de búsqueda (clics, impresiones, CTR,
// posición) de la propiedad de Search Console de Madcarmo para la sección
// inferior del panel Admin → Analytics.
//
// Mismo criterio y misma forma que lib/analytics/ga4_data_api_client.ts
// (Wompi, Measurement Protocol, MailerLite): `fetch` nativo + `node:crypto`,
// sin @google-analytics/data ni google-auth-library. Se firma un JWT de
// cuenta de servicio y se canjea por un access token OAuth2 (cacheado en
// memoria del proceso). Deliberadamente NO reutiliza el helper de token de
// ga4_data_api_client.ts: aquel usa otro `scope` y no está exportado; copiar
// ~40 líneas es más seguro que acoplar/modificar la integración de GA4 que
// ya funciona.
//
// SECRETOS: GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (y en menor medida el email y
// la site URL) se leen de env server-only y NUNCA se devuelven, ni se
// registran en logs, ni se incluyen en un error propagado al caller. Los
// mensajes de SearchConsoleApiError son genéricos (código HTTP, "timeout", …).

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SEARCH_CONSOLE_API_BASE = 'https://searchconsole.googleapis.com/webmasters/v3'
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const REQUEST_TIMEOUT_MS = 12_000

type SearchConsoleConfig = {
  siteUrl: string
  clientEmail: string
  privateKey: string
}

// La propiedad de Search Console se representa como propiedad de DOMINIO
// ("sc-domain:madcarmo.com") o como PREFIJO DE URL ("https://madcarmo.com/").
// Se usa EXACTAMENTE el valor configurado por el usuario; nunca se deriva ni
// se crea/modifica ninguna propiedad.
function isValidSiteUrl(value: string): boolean {
  return /^sc-domain:\S+$/.test(value) || /^https?:\/\/\S+$/.test(value)
}

// Si falta cualquiera de las 3 variables, o la site URL no tiene una forma
// válida, la integración se considera "sin configurar" y el servicio
// devuelve un estado limpio en vez de intentar la llamada. GA4 no se ve
// afectado: es otra ruta de código.
function readSearchConsoleConfig(): SearchConsoleConfig | null {
  const siteUrl = process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL?.trim()
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()
  // Vercel guarda la clave con "\n" escapados; en local puede tener saltos
  // reales — se aceptan ambos (mismo tratamiento que ga4_data_api_client.ts).
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n').trim()

  if (!siteUrl || !isValidSiteUrl(siteUrl) || !clientEmail || !privateKey) return null

  return { siteUrl, clientEmail, privateKey }
}

export function isSearchConsoleConfigured(): boolean {
  return readSearchConsoleConfig() !== null
}

export class SearchConsoleApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SearchConsoleApiError'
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
    throw new SearchConsoleApiError(
      aborted ? 'Search Console API: timeout' : 'Search Console API: no accesible'
    )
  } finally {
    clearTimeout(timer)
  }
}

async function getAccessToken(config: SearchConsoleConfig): Promise<string> {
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
    throw new SearchConsoleApiError('Search Console API: credencial de servicio inválida')
  }

  const res = await fetchWithTimeout(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }),
  })

  if (!res.ok) throw new SearchConsoleApiError(`Search Console API: canje de token falló (${res.status})`)

  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!json?.access_token) throw new SearchConsoleApiError('Search Console API: canje de token sin access_token')

  cachedToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) }
  return cachedToken.value
}

// ---- Forma (subconjunto usado) de searchAnalytics.query ----

export type SearchAnalyticsDimension = 'query' | 'page' | 'device' | 'country' | 'date' | 'searchAppearance'

export type SearchAnalyticsQueryRequest = {
  startDate: string // 'YYYY-MM-DD'
  endDate: string // 'YYYY-MM-DD'
  dimensions?: SearchAnalyticsDimension[]
  rowLimit?: number
  type?: 'web' | 'image' | 'video' | 'news' | 'discover' | 'googleNews'
}

export type SearchAnalyticsApiRow = {
  keys?: string[]
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
}

async function queryOnce(
  config: SearchConsoleConfig,
  token: string,
  request: SearchAnalyticsQueryRequest
): Promise<SearchAnalyticsApiRow[]> {
  const res = await fetchWithTimeout(
    `${SEARCH_CONSOLE_API_BASE}/sites/${encodeURIComponent(config.siteUrl)}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(request),
    }
  )

  if (res.status === 401 || res.status === 403) {
    // Token vencido/rotado, la cuenta de servicio no es usuario de la
    // propiedad de Search Console, o la Search Console API no está
    // habilitada en el proyecto — invalida el token cacheado.
    cachedToken = null
    throw new SearchConsoleApiError(`Search Console API: acceso denegado (${res.status})`)
  }
  if (res.status === 429) {
    throw new SearchConsoleApiError('Search Console API: límite de cuota (429)')
  }
  if (!res.ok) throw new SearchConsoleApiError(`Search Console API: respondió ${res.status}`)

  const json = (await res.json().catch(() => null)) as { rows?: SearchAnalyticsApiRow[] } | null
  return json?.rows ?? []
}

// searchAnalytics.query NO admite batch nativo (a diferencia de
// batchRunReports de GA4). Esta función canjea el token UNA vez y dispara
// las N consultas en paralelo, de forma que el caller (lib/services/
// admin_search_console_service.ts) recibe la misma forma "lista de
// resultados" que con GA4. Si cualquiera falla, se propaga el error (el
// servicio lo captura y devuelve un estado limpio, sin afectar a GA4).
export async function runSearchAnalyticsQueries(
  requests: SearchAnalyticsQueryRequest[]
): Promise<SearchAnalyticsApiRow[][]> {
  const config = readSearchConsoleConfig()
  if (!config) throw new SearchConsoleApiError('Search Console API: sin configurar')

  const token = await getAccessToken(config)
  return Promise.all(requests.map((request) => queryOnce(config, token, request)))
}

// SOLO PARA TESTS: limpia el token cacheado entre casos.
export function __resetSearchConsoleTokenForTests(): void {
  cachedToken = null
}
