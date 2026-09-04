import Script from 'next/script'
import { GTM_CONTAINER_ID, isValidGtmContainerId } from '@/lib/constants/gtm'

// Instalación base de Google Tag Manager — adaptación del snippet oficial de
// Google al App Router de Next.js con `next/script`, siguiendo el patrón del
// componente oficial `@next/third-parties` `GoogleTagManager`:
//
//   - <GoogleTagManagerScript />  -> bootstrap del contenedor. Se monta una
//     sola vez, en el layout raíz (app/layout.tsx), así que GTM queda
//     disponible en TODAS las rutas del sitio sin repetirlo página por página.
//     Se parte en dos `<Script strategy="afterInteractive">` (la estrategia
//     recomendada por Next.js para "tag managers"):
//       a) uno inline que SOLO siembra `window.dataLayer` con el evento
//          `gtm.js` — sin tocar el DOM, nada que pueda lanzar;
//       b) otro con `src` al `gtm.js` del contenedor — lo carga el propio
//          `next/script` (append controlado), sin el truco
//          `getElementsByTagName('script')[0]` + `f.parentNode.insertBefore`
//          del snippet HTML de Google, que asume ser un <script> insertado por
//          el parser en <head> y rompe (`f` undefined) al ejecutarse como
//          contenido inline de `next/script`.
//   - <GoogleTagManagerNoScript />  -> el <noscript> que debe ir
//     inmediatamente después de la apertura de <body> (fallback sin JS).
//
// ALCANCE DELIBERADO DE ESTA FASE: solo se carga el contenedor. Aquí NO se
// inicializa `dataLayer` con datos, NO se emiten eventos personalizados, NO
// se envía ninguna PII (emails, teléfonos, documentos, direcciones…) y NO se
// instala gtag.js / Google Analytics 4 por separado. GA4 (G-31S000HRP4), los
// eventos de ecommerce y cualquier pixel de terceros se configurarán más
// adelante DENTRO de GTM, no en este código.

const containerId = GTM_CONTAINER_ID
const enabled = isValidGtmContainerId(containerId)

export function GoogleTagManagerScript() {
  if (!enabled) return null

  return (
    <>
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
