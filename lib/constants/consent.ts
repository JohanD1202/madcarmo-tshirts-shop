// Consentimiento de cookies / tecnologías de medición de Madcarmo.
//
// Madcarmo apunta principalmente a Colombia (Ley 1581 de 2012 + Decreto
// 1377 de 2013 + guía de cookies de la SIC): las cookies estrictamente
// necesarias (sesión de Supabase Auth, token de carrito `mdc_gc`,
// preferencia de tema, borradores de checkout/PQRSF) NO pasan por acá — se
// prestan porque sin ellas la tienda no funciona. Este módulo solo modela
// la decisión del visitante sobre lo NO esencial, que hoy es exactamente
// una cosa: la medición de Google Analytics 4 (cargada dentro del
// contenedor GTM-TK7GGQMH — ver components/analytics/GoogleTagManager.tsx).
//
// Estado posible del visitante:
//   - 'unset'   : todavía no decidió -> se muestra el aviso; GA4 arranca con
//                 analytics_storage = 'denied' (Consent Mode v2).
//   - 'granted' : aceptó la medición -> analytics_storage = 'granted'.
//   - 'denied'  : la rechazó -> analytics_storage sigue 'denied'.
//
// NO se conceden nunca permisos publicitarios (ad_storage / ad_user_data /
// ad_personalization): Madcarmo no usa Google Ads ni remarketing. Quedan
// fijos en 'denied' en el Consent Mode y este módulo ni siquiera los expone.

export type ConsentDecision = 'granted' | 'denied'
export type ConsentState = ConsentDecision | 'unset'

// Cookie propia de primera parte. NO es HttpOnly a propósito: el banner y
// el Consent Mode (script inline de GTM) la leen/escriben desde el
// navegador. SameSite=Lax, Secure sobre HTTPS, Path=/ (ver consent_store.ts).
export const CONSENT_COOKIE_NAME = 'madcarmo_consent'

// 180 días (~6 meses): dentro del rango habitual para renovar el
// consentimiento de analítica. Pasado ese plazo la cookie caduca y el aviso
// vuelve a mostrarse.
export const CONSENT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180

// Versión del texto/alcance del consentimiento. Si algún día cambia lo que
// se informa en el aviso (otro servicio, otra finalidad), subir este número
// invalida las decisiones guardadas con la versión anterior y el aviso se
// vuelve a mostrar. El valor de la cookie es `v<versión>:<decisión>`.
export const CONSENT_VERSION = 1

const VALUE_PREFIX = `v${CONSENT_VERSION}:`

export function serializeConsentCookieValue(decision: ConsentDecision): string {
  return `${VALUE_PREFIX}${decision}`
}

// Parser puro y tolerante: cualquier valor que no sea EXACTAMENTE
// `v<versión-actual>:granted` o `v<versión-actual>:denied` (cookie ausente,
// versión vieja, valor corrupto/manipulado) se trata como 'unset' — se
// prefiere volver a preguntar antes que asumir un consentimiento que no
// consta.
export function parseConsentCookieValue(raw: string | null | undefined): ConsentState {
  if (!raw) return 'unset'
  if (raw === `${VALUE_PREFIX}granted`) return 'granted'
  if (raw === `${VALUE_PREFIX}denied`) return 'denied'
  return 'unset'
}
