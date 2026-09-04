import type { NextConfig } from "next";

// Único origen externo confirmado por inspección del proyecto para
// imágenes/API del navegador: el proyecto Supabase (Storage + PostgREST vía
// supabase-js). Se centraliza acá para no repetir el hostname entre
// `images.remotePatterns` y la CSP de abajo.
const SUPABASE_HOSTNAME = 'lbzqtfkpocsvsqmufgxx.supabase.co';

// Google Tag Manager — instalación base del contenedor GTM-TK7GGQMH (ver
// components/analytics/GoogleTagManager.tsx). Único host de GTM: `gtm.js` se
// descarga de aquí, el `<noscript>` embebe `ns.html` de aquí en un <iframe>, y
// el runtime de GTM hace beacons a este mismo host. NO se incluye todavía
// ningún dominio de Google Analytics (`*.google-analytics.com`,
// `*.analytics.google.com`): GA4 aún NO está configurado dentro de GTM.
const GTM_HOSTNAME = 'www.googletagmanager.com';

// SEC-02 (auditoría de seguridad) — CSP en modo Report-Only.
//
// Inventario de orígenes externos REALMENTE usados por el proyecto,
// confirmado por inspección (no inferido):
//   - Wompi (checkout.wompi.co, sandbox/production.wompi.co): el pago SIEMPRE
//     ocurre por `window.location.href = checkoutUrl` (navegación de página
//     completa — ver components/checkout/PaymentMethodStep.tsx), nunca por
//     fetch/XHR/iframe desde el navegador. Una navegación de nivel superior
//     NO está sujeta a `connect-src`/`script-src`/`frame-src` — por eso Wompi
//     no aparece en esta política. `lib/payments/wompi_client.ts` es
//     explícitamente server-only (webhook + página de retorno).
//   - Google OAuth: `supabase.auth.signInWithOAuth({ provider: 'google' })`
//     (app/login/page.tsx) también resuelve en una navegación de página
//     completa hacia el propio dominio de Supabase Auth y luego a Google —
//     no es un fetch del navegador hacia accounts.google.com, así que tampoco
//     requiere entrada propia en la CSP.
//   - Google Fonts: se usa `next/font/google` (Fredoka, ver app/layout.tsx),
//     que Next.js descarga en build time y sirve desde el propio dominio —
//     NO hay requests en runtime a fonts.googleapis.com/fonts.gstatic.com
//     (confirmado: cero referencias a esos hosts en todo el repo).
//   - Google Tag Manager (`GTM_HOSTNAME`): sí se usa desde el navegador —
//     `next/script` inyecta `gtm.js` (elemento <script> → cubierto por
//     `script-src`, del que hereda `script-src-elem` al no declararse este
//     por separado), el runtime de GTM hace fetch/beacons (`connect-src`),
//     puede cargar pixeles (`img-src`) y el bloque `<noscript>` embebe
//     `ns.html` en un <iframe> (`frame-src`). No hay otro analytics/script de
//     terceros: `package.json` no tiene `@vercel/analytics` ni otra librería
//     de analítica.
//   - Supabase (`SUPABASE_HOSTNAME`): sí se usa desde el navegador —
//     supabase-js llama a PostgREST/Auth vía `fetch`, y next/image sirve
//     imágenes de Supabase Storage. No se usa Realtime/WebSockets (sin
//     `.channel(` en todo el repo), así que no hace falta permitir `wss:`.
//
// Por eso: `connect-src`/`img-src` incluyen Supabase; nada más. `script-src`/
// `style-src` incluyen 'unsafe-inline' deliberadamente en esta primera fase
// — es Report-Only (no bloquea nada todavía) y evita ruido de reporte por
// los scripts inline de hidratación de Next.js y los `style="font-size"`
// inline que ya usa el HTML sanitizado de descripciones de producto (ver
// lib/utils/rich_description.ts). Endurecer a nonces por request requeriría
// tocar proxy.ts y app/layout.tsx — fuera del alcance de SEC-02.
//
// GTM (`GTM_HOSTNAME`) se añade a `script-src`, `img-src`, `connect-src` y a
// una nueva directiva `frame-src` (el <iframe> del `<noscript>` de GTM). Sigue
// siendo Report-Only: no cambia el enforcement, solo evita que el navegador
// reporte estas cargas como violación. No se añade `script-src-elem` aparte
// porque, al no estar declarada, hereda de `script-src`.
const CSP_REPORT_ONLY = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline' https://${GTM_HOSTNAME}`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' https://${SUPABASE_HOSTNAME} https://${GTM_HOSTNAME} data:`,
  `font-src 'self'`,
  `connect-src 'self' https://${SUPABASE_HOSTNAME} https://${GTM_HOSTNAME}`,
  `frame-src 'self' https://${GTM_HOSTNAME}`,
  `frame-ancestors 'none'`,
  `form-action 'self'`,
  `base-uri 'self'`,
  `object-src 'none'`,
].join('; ')

const nextConfig: NextConfig = {
  // Deja de anunciar el framework en la respuesta (`X-Powered-By: Next.js`)
  // — reduce fingerprinting trivial del stack. Config nativa de Next.js, sin
  // dependencias ni lógica adicional.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: SUPABASE_HOSTNAME,
      },
    ],
    // 90 se usa en las imágenes de producto (tarjeta y ficha) para que se
    // vean nítidas incluso cuando `sizes` ya limita el ancho pedido al
    // tamaño real en pantalla (ver ProductCard.tsx / ProductGallery.tsx).
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            // Deshabilita APIs de navegador que el proyecto no usa en
            // ningún punto confirmado por inspección (sin
            // navigator.geolocation/mediaDevices/PaymentRequest/usb en todo
            // el repo). No incluye ninguna que sí se use.
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          // Report-Only: solo reporta violaciones a la consola del
          // navegador (sin `report-to`/`report-uri` configurado — el
          // proyecto no tiene un endpoint de recolección de reportes; ver
          // sección 6 del reporte de SEC-02). Nunca bloquea nada.
          { key: 'Content-Security-Policy-Report-Only', value: CSP_REPORT_ONLY },
        ],
      },
    ]
  },
};

export default nextConfig;