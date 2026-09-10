import Script from 'next/script'
import { GTM_CONTAINER_ID, isValidGtmContainerId } from '@/lib/constants/gtm'
import { CONSENT_COOKIE_NAME, serializeConsentCookieValue } from '@/lib/constants/consent'

// Instalación base de Google Tag Manager — adaptación del snippet oficial de
// Google al App Router de Next.js con `next/script`, siguiendo el patrón del
// componente oficial `@next/third-parties` `GoogleTagManager`:
//
//   - <GoogleTagManagerScript />  -> bootstrap del contenedor. Se monta una
//     sola vez, en el layout raíz (app/layout.tsx), así que GTM queda
//     disponible en TODAS las rutas del sitio sin repetirlo página por página.
//     Se parte en tres `<Script strategy="afterInteractive">` (la estrategia
//     recomendada por Next.js para "tag managers"), en ESTE orden — Next.js
//     inyecta y ejecuta los scripts de una misma estrategia en el orden en
//     que se declaran:
//       0) `gtm-consent-default`: Google Consent Mode v2. Fija el estado por
//          defecto ANTES de que gtm.js pueda disparar ninguna etiqueta —
//          analytics_storage y los 3 permisos publicitarios en 'denied',
//          salvo analytics_storage si la cookie `madcarmo_consent` ya dice
//          'granted' (visitante que aceptó en una visita anterior). Cargar
//          GTM NO equivale a tener consentimiento para GA4: sin este bloque,
//          la etiqueta GA4 del contenedor mediría desde la primera visita.
//       a) `gtm-base`: siembra `window.dataLayer` con el evento `gtm.js` —
//          sin tocar el DOM, nada que pueda lanzar.
//       b) `gtm-loader`: el `src` al `gtm.js` del contenedor — lo carga el
//          propio `next/script` (append controlado), sin el truco
//          `getElementsByTagName('script')[0]` + `f.parentNode.insertBefore`
//          del snippet HTML de Google, que asume ser un <script> insertado
//          por el parser en <head> y rompe (`f` undefined) como contenido
//          inline de `next/script`.
//   - <GoogleTagManagerNoScript />  -> el <noscript> que debe ir
//     inmediatamente después de la apertura de <body> (fallback sin JS).
//
// ALCANCE: se carga el contenedor y se declara el Consent Mode. GA4
// (G-31S000HRP4) y sus eventos de ecommerce se disparan DENTRO de GTM y
// respetan `analytics_storage`. El `update` del consentimiento (cuando el
// visitante actúa sobre el aviso) lo emite lib/consent/consent_store.ts. NO
// se conceden nunca `ad_storage` / `ad_user_data` / `ad_personalization`:
// Madcarmo no usa Google Ads ni remarketing. NO se instala gtag.js por
// separado ni ningún pixel de terceros.

const containerId = GTM_CONTAINER_ID
const enabled = isValidGtmContainerId(containerId)

// Snippet de Consent Mode v2. Lee la cookie propia `madcarmo_consent` de
// forma síncrona (misma que escribe consent_store.ts) para no arrancar en
// 'denied' a un visitante que ya había aceptado — evita perder su primer
// pageview tras recargar. `wait_for_update: 500` da margen a que el banner
// emita su `update` antes de que las etiquetas se disparen.
const CONSENT_DEFAULT_SNIPPET = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = window.gtag || gtag;
var mdcConsent = 'denied';
try {
  var m = document.cookie.match(/(?:^|; )${CONSENT_COOKIE_NAME}=([^;]*)/);
  if (m && decodeURIComponent(m[1]) === '${serializeConsentCookieValue('granted')}') mdcConsent = 'granted';
} catch (e) {}
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: mdcConsent,
  wait_for_update: 500
});
`.trim()

export function GoogleTagManagerScript() {
  if (!enabled) return null

  return (
    <>
      {/* (0) Consent Mode v2 — estado por defecto, antes que nada de GTM. */}
      <Script id="gtm-consent-default" strategy="afterInteractive">
        {CONSENT_DEFAULT_SNIPPET}
      </Script>
      {/* (a) Inicialización mínima de dataLayer — solo `push`, sin DOM. */}
      <Script id="gtm-base" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];window.dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});`}
      </Script>
      {/* (b) Carga del contenedor — `next/script` inserta este <script src>
          por su cuenta; sin getElementsByTagName/parentNode. */}
      <Script
        id="gtm-loader"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtm.js?id=${containerId}`}
      />
    </>
  )
}

export function GoogleTagManagerNoScript() {
  if (!enabled) return null

  return (
    <noscript>
      <iframe
        src={`https://www.googletagmanager.com/ns.html?id=${containerId}`}
        height="0"
        width="0"
        style={{ display: 'none', visibility: 'hidden' }}
        title="Google Tag Manager"
      />
    </noscript>
  )
}
