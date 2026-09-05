// Measurement ID de Google Analytics 4 de Madcarmo.
//
// La etiqueta "Google tag" (GA4) ya está configurada y PUBLICADA dentro del
// contenedor GTM (ver lib/constants/gtm.ts / components/analytics/GoogleTagManager.tsx)
// — este archivo NO instala GA4 ni carga gtag.js por su cuenta, solo expone
// el mismo id que esa etiqueta ya usa, para dos consumidores nuevos:
//   1. Navegador (lib/analytics/ga4_identity.ts): le pide su propio
//      client_id/session_id a esa etiqueta ya publicada (`gtag('get', ...)`),
//      y como fallback arma el nombre de la cookie de sesión (`_ga_<id>`).
//   2. Servidor (lib/analytics/ga4_measurement_protocol_client.ts): arma la
//      URL de Measurement Protocol para el evento `purchase`.
//
// Público a propósito (NEXT_PUBLIC_*): un Measurement ID no es secreto — es
// el mismo valor que ya viaja en cualquier petición pública de gtag.js/GTM.
// Lo que SÍ es secreto es GA4_MP_API_SECRET (servidor únicamente, ver
// .env.example) — nunca este id.
export const GA4_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || 'G-31S000HRP4'
