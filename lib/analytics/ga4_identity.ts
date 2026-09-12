import { GA4_MEASUREMENT_ID } from '@/lib/constants/ga4'
import { hasAnalyticsConsent } from '@/lib/consent/consent_store'

// Captura BEST-EFFORT del client_id/session_id que la etiqueta GA4 ya
// publicada (dentro de GTM-TK7GGQMH) le asigna a este visitante — se usa
// exclusivamente para que el evento `purchase` (Measurement Protocol,
// servidor) pueda asociarse a la misma sesión/origen/campaña que GA4 ya
// registró en el navegador (ver checkout: PaymentMethodStep.tsx ->
// startWompiPaymentAction -> payment_attempts.ga_client_id/ga_session_id).
//
// CONSENTIMIENTO: sin consentimiento explícito de analítica
// (hasAnalyticsConsent(), ver lib/consent/consent_store.ts) NO se captura
// nada — resuelve directo a { clientId: null, sessionId: null }. Con Consent
// Mode en 'denied' GA4 ni siquiera escribe la cookie `_ga`, pero este gate
// lo hace explícito y además cierra el camino server-side: sin client_id,
// lib/analytics/ga4_purchase_event.ts NO envía el `purchase` a GA4.
//
// GARANTÍAS (no negociables, ver especificación):
//   - NUNCA lanza. Cualquier fallo (gtag ausente, timeout, cookie con
//     formato irreconocible) resuelve a { clientId: null, sessionId: null }.
//   - NUNCA bloquea el checkout: el timeout de la vía primaria acota el
//     peor caso, y se llama con un "warm-up" temprano (ver
//     app/carrito/page.tsx) para que ya esté resuelta cuando el comprador
//     llega al botón de pago.
//   - Preferible perder atribución que guardar un valor incorrecto: si un
//     formato no se reconoce con certeza, se descarta (null), nunca se
//     adivina.

export type Ga4Identity = {
  clientId: string | null
  sessionId: string | null
}

const GTAG_TIMEOUT_MS = 800

type GtagFn = (...args: unknown[]) => void

function getGtag(): GtagFn | null {
  if (typeof window === 'undefined') return null
  const candidate = (window as unknown as { gtag?: unknown }).gtag
  return typeof candidate === 'function' ? (candidate as GtagFn) : null
}

// Vía primaria: gtag('get', ...) es la forma oficialmente documentada por
// Google para obtener client_id/session_id tanto si gtag.js se cargó
// directo como si lo maneja GTM (que es el caso acá) — la propia etiqueta
// "Google tag" ya publicada define `window.gtag` como wrapper del mismo
// dataLayer que usa GTM. Es asíncrona y puede no estar lista todavía
// (GTM carga con strategy="afterInteractive"), de ahí el timeout.
function viaGtag(gtag: GtagFn, measurementId: string, timeoutMs: number): Promise<Ga4Identity> {
  return new Promise((resolve) => {
    const result: Ga4Identity = { clientId: null, sessionId: null }
    let settled = false
    let pending = 2

    function finish() {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }

    function markDone() {
      pending -= 1
      if (pending <= 0) finish()
    }

    const timer = setTimeout(finish, timeoutMs)

    try {
      gtag('get', measurementId, 'client_id', (id: unknown) => {
        if (typeof id === 'string' && id) result.clientId = id
        markDone()
      })
      gtag('get', measurementId, 'session_id', (id: unknown) => {
        if (typeof id === 'string' && id) result.sessionId = id
        markDone()
      })
    } catch {
      finish()
    }
  })
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null

  try {
    const escaped = name.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&')
    const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  } catch {
    return null
  }
}

// Fallback de client_id: formato estable de gtag.js/analytics.js desde
// hace años y documentado por Google — "GA1.<profundidad_de_dominio>.<id1>.<id2>",
// client_id = "<id1>.<id2>". No ha cambiado entre versiones de la librería.
export function parseClientIdFromGaCookie(raw: string | null): string | null {
  if (!raw) return null
  const match = raw.match(/^GA1\.\d+\.(\d+\.\d+)$/)
  return match ? match[1] : null
}

// Fallback de session_id: a diferencia de `_ga`, el formato de la cookie de
// sesión de GA4 (`_ga_<measurement-id-sin-"G-">`) NO es único — coexisten
// dos formatos reales según la versión de la librería:
//   GS1 (dot-separated):  GS1.<profundidad>.<session_id>.<n>.<engaged>.<ts>...
//   GS2 (key=valor con $): GS2.<profundidad>.s<session_id>$o<n>$g<engaged>$t<ts>...
// Se reconocen AMBOS de forma explícita y nada más — cualquier otro valor
// (versión futura, cookie corrupta/truncada) devuelve null: perder
// atribución de sesión es preferible a persistir un valor inventado.
export function parseSessionIdFromGaSessionCookie(raw: string | null): string | null {
  if (!raw) return null

  if (raw.startsWith('GS2.')) {
    // El session_id va en el token "s<dígitos>" del último segmento
    // (clave=valor separados por '$'), siempre precedido por el '.' que
    // cierra "GS2.<profundidad>." o por un '$' anterior — nunca al inicio
    // absoluto del string (eso lo ocupa el propio "GS2").
    const match = raw.match(/[.$]s(\d+)(?:\$|$)/)
    return match ? match[1] : null
  }

  if (raw.startsWith('GS1.')) {
    const parts = raw.split('.')
    if (parts.length >= 3 && /^\d+$/.test(parts[2])) return parts[2]
    return null
  }

  return null
}

function gaSessionCookieName(measurementId: string): string {
  return `_ga_${measurementId.replace(/^G-/, '')}`
}

let cached: Promise<Ga4Identity> | null = null

// Memoizada por carga de página: se puede llamar tantas veces como haga
// falta (warm-up en app/carrito/page.tsx + lectura real en
// PaymentMethodStep.tsx) sin repetir la captura.
export function getGa4Identity(): Promise<Ga4Identity> {
  if (cached) return cached

  cached = (async (): Promise<Ga4Identity> => {
    if (typeof window === 'undefined') return { clientId: null, sessionId: null }
    // Sin consentimiento de analítica no se lee ni la cookie `_ga` ni se
    // consulta gtag: el evento `purchase` quedará sin client_id y no se
    // enviará a GA4 (ver ga4_purchase_event.ts).
    if (!hasAnalyticsConsent()) return { clientId: null, sessionId: null }

    try {
      const gtag = getGtag()
      const viaApi = gtag
        ? await viaGtag(gtag, GA4_MEASUREMENT_ID, GTAG_TIMEOUT_MS)
        : { clientId: null, sessionId: null }

      const clientId = viaApi.clientId ?? parseClientIdFromGaCookie(readCookie('_ga'))
      const sessionId =
        viaApi.sessionId ?? parseSessionIdFromGaSessionCookie(readCookie(gaSessionCookieName(GA4_MEASUREMENT_ID)))

      return { clientId, sessionId }
    } catch (err) {
      console.warn('[ga4-identity] no se pudo capturar client_id/session_id (no bloquea el checkout)', err)
      return { clientId: null, sessionId: null }
    }
  })()

  return cached
}

// SOLO PARA TESTS: limpia la memoización entre casos (el módulo real nunca
// necesita esto — una carga de página real solo importa el módulo una vez).
export function __resetGa4IdentityCacheForTests(): void {
  cached = null
}
