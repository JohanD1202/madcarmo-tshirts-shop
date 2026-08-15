// Tipo puro (sin runtime, sin imports) a propósito: NewsletterPromo.tsx /
// NewsletterPromoModal.tsx ('use client') lo necesitan solo para tipar
// props, y lib/constants/newsletter_promo.ts (getNewsletterPromoConfig)
// importa desde Supabase server-side (next/headers, vía
// newsletter_settings_service.ts) — si esos componentes de cliente
// importaran el tipo directamente desde ese archivo, Turbopack arrastra
// igual todo el módulo (incluida la cadena a next/headers) al bundle del
// navegador y el build falla ("You're importing a module that depends on
// next/headers"), aunque el import sea `import type`. Vivir en un archivo
// sin ningún import evita el problema de raíz.
export type NewsletterPromoConfig = {
  enabled: boolean
  discountPercentage: number
  title: string
  // Ruta de la imagen del modal (columna izquierda, ver referencia visual).
  // Todavía no existe el archivo real a propósito (ver requisito "imagen
  // placeholder") — el modal la usa como CSS background-image, así que
  // mientras el archivo no exista simplemente no se ve nada (nunca un ícono
  // de imagen rota). Basta con agregar el archivo en `public/newsletter/`
  // para que aparezca, sin tocar ningún componente.
  image: string
  // true cuando el servidor ya sabe (sesión iniciada + email con status
  // 'confirmed' en newsletter_subscribers, ver getNewsletterSubscriptionStatus)
  // que este visitante ya está suscrito. Siempre false para invitados sin
  // sesión — no hay email con el que consultar. NewsletterPromo.tsx usa esto
  // para no ofrecer de nuevo la captación (ni la barra, ni el auto-open) a
  // quien ya está suscrito.
  subscribed: boolean
}
