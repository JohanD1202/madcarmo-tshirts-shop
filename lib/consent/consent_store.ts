import {
  CONSENT_COOKIE_MAX_AGE_SECONDS,
  CONSENT_COOKIE_NAME,
  parseConsentCookieValue,
  serializeConsentCookieValue,
  type ConsentDecision,
  type ConsentState,
} from '@/lib/constants/consent'

// Fuente única de verdad EN EL NAVEGADOR de la decisión de cookies de
// analítica (ver lib/constants/consent.ts para el modelo y el contexto
// legal). Mismo patrón que lib/newsletter/newsletter_promo_dismissed_store.ts:
// un módulo con estado propio + API de useSyncExternalStore, sin 'use client'
// (no es un componente) pero todo protegido por `typeof window`, así
// importarlo desde un Server Component no rompe.
//
// La cookie `madcarmo_consent` es la persistencia real (también legible
// server-side: app/layout.tsx la lee para sembrar el estado inicial del
// banner sin parpadeo). `localStorage` es solo un espejo de respaldo por si
// la cookie se pierde. NO se crea ninguna otra cookie ni clave.

type Listener = () => void

// ── Estado de la decisión ──────────────────────────────────────────────────
let state: ConsentState = 'unset'
const consentListeners = new Set<Listener>()

// ── "Abrir preferencias" ───────────────────────────────────────────────────
// Señal aparte para el enlace "Configurar cookies" del footer: cuando el
// visitante ya decidió (state !== 'unset') el banner no se muestra, salvo
// que pida revisarlo. No se persiste — es efímero, solo para esta vista.
let preferencesOpen = false
const preferencesListeners = new Set<Listener>()

function emitConsent(): void {
  consentListeners.forEach((listener) => listener())
}

function emitPreferences(): void {
  preferencesListeners.forEach((listener) => listener())
}

function readConsentCookie(): ConsentState {
  if (typeof document === 'undefined') return 'unset'
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${CONSENT_COOKIE_NAME}=([^;]*)`)
    )
    return parseConsentCookieValue(match ? decodeURIComponent(match[1]) : null)
  } catch {
    return 'unset'
  }
}

// Lectura síncrona al cargar el módulo (antes de que exista cualquier
// componente montado), igual que el store del newsletter — así el snapshot
// del cliente ya es el valor real desde el primer render tras hidratar.
if (typeof window !== 'undefined') {
  const fromCookie = readConsentCookie()
  if (fromCookie !== 'unset') {
    state = fromCookie
  } else {
    // Respaldo: si la cookie se perdió pero quedó el espejo en localStorage.
    try {
      const mirrored = window.localStorage.getItem(CONSENT_COOKIE_NAME)
      state = parseConsentCookieValue(mirrored)
    } catch {
      state = 'unset'
    }
  }
}

function persist(decision: ConsentDecision): void {
  const value = serializeConsentCookieValue(decision)

  try {
    const secure = typeof location !== 'undefined' && location.protocol === 'https:'
    document.cookie =
      `${CONSENT_COOKIE_NAME}=${encodeURIComponent(value)}; path=/; ` +
      `max-age=${CONSENT_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure ? '; Secure' : ''}`
  } catch {
    // Sin acceso a document.cookie — el espejo de abajo y el estado en
    // memoria mantienen la decisión por el resto de la sesión.
  }

  try {
    window.localStorage.setItem(CONSENT_COOKIE_NAME, value)
  } catch {
    // localStorage no disponible (modo privado, cuota) — no es crítico.
  }
}

// Puente con Google Consent Mode v2. El default ('denied' en todo, salvo
// analytics_storage si la cookie ya decía 'granted') lo fija el <Script>
// inline `gtm-consent-default` ANTES de que cargue gtm.js (ver
// components/analytics/GoogleTagManager.tsx). Acá solo se emite el `update`
// cuando el visitante actúa sobre el banner. SOLO analytics_storage — nunca
// se conceden los permisos publicitarios (Madcarmo no usa Google Ads).
function updateConsentMode(decision: ConsentDecision): void {
  try {
    const w = window as unknown as { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[] }
    if (typeof w.gtag === 'function') {
      w.gtag('consent', 'update', { analytics_storage: decision })
    } else if (Array.isArray(w.dataLayer)) {
      // Respaldo si `gtag` todavía no está definido: el mismo shape que
      // gtag() habría empujado (`arguments` como array-like).
      w.dataLayer.push(['consent', 'update', { analytics_storage: decision }])
    }
  } catch {
    // Nunca romper la UI del banner por un fallo al hablar con GTM.
  }
}

// ── API pública ────────────────────────────────────────────────────────────

export function subscribeConsent(listener: Listener): () => void {
  consentListeners.add(listener)
  return () => consentListeners.delete(listener)
}

export function getConsentSnapshot(): ConsentState {
  return state
}

// useSyncExternalStore exige un snapshot de servidor estable. app/layout.tsx
// pasa el valor leído de la cookie server-side como `initialState` y usa
// `() => initialState` para esto — así no hay diferencia servidor/cliente
// para un visitante que ya decidió. Este default 'unset' es solo el
// fallback para contextos sin ese valor.
export function getServerConsentSnapshot(): ConsentState {
  return 'unset'
}

// `true` solo con consentimiento explícito de analítica. Lo consultan de
// forma directa (no como hook) lib/analytics/ga4_dataclayer.ts (gate de los
// 6 eventos del dataLayer) y lib/analytics/ga4_identity.ts (captura de
// client_id/session_id). Sin 'granted' => no se genera ningún tracking
// analítico identificable.
export function hasAnalyticsConsent(): boolean {
  return state === 'granted'
}

export function setConsent(decision: ConsentDecision): void {
  preferencesOpen = false
  emitPreferences()

  if (state === decision) return
  state = decision

  if (typeof window !== 'undefined') {
    persist(decision)
    updateConsentMode(decision)
  }

  emitConsent()
}

export function subscribeConsentPreferences(listener: Listener): () => void {
  preferencesListeners.add(listener)
  return () => preferencesListeners.delete(listener)
}

export function getConsentPreferencesOpenSnapshot(): boolean {
  return preferencesOpen
}

export function getServerConsentPreferencesOpenSnapshot(): boolean {
  return false
}

// Lo llama el botón "Configurar cookies" del footer — reabre el aviso para
// que el visitante pueda cambiar una decisión ya tomada (derecho a revocar,
// Ley 1581 art. 8).
export function openConsentPreferences(): void {
  if (preferencesOpen) return
  preferencesOpen = true
  emitPreferences()
}

export function closeConsentPreferences(): void {
  if (!preferencesOpen) return
  preferencesOpen = false
  emitPreferences()
}

// SOLO PARA TESTS: reinicia el módulo entre casos (una carga de página real
// importa el módulo una sola vez).
export function __resetConsentStoreForTests(next: ConsentState = 'unset'): void {
  state = next
  preferencesOpen = false
  consentListeners.clear()
  preferencesListeners.clear()
}
