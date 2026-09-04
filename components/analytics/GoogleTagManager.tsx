import Script from 'next/script'
import { GTM_CONTAINER_ID, isValidGtmContainerId } from '@/lib/constants/gtm'

// Instalación base de Google Tag Manager — equivalente 1:1 al snippet oficial
// de Google, adaptado al App Router de Next.js con `next/script`:
//
//   - <GoogleTagManagerScript />  -> el <script> bootstrap del contenedor. Se
//     monta una sola vez, en el layout raíz (app/layout.tsx), así que GTM
//     queda disponible en TODAS las rutas del sitio sin repetirlo página por
//     página. Usa `strategy="afterInteractive"` — la estrategia que la
//     documentación de Next.js recomienda para "tag managers" y la misma que
//     usa el componente oficial `@next/third-parties` `GoogleTagManager`. El
//     IIFE (idéntico al snippet oficial de Google) inserta entonces
//     `https://www.googletagmanager.com/gtm.js` en el <head>, exactamente
//     igual que la instalación manual de Google.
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
    <Script id="gtm-base" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'dataLayer','${containerId}');`}
    </Script>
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
