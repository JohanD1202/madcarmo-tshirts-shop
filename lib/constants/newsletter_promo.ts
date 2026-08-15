import { getNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'
import { getNewsletterSubscriptionStatus } from '@/lib/services/newsletter_service'
import type { NewsletterPromoConfig } from '@/types/newsletter_promo'

// Configuración de la promoción "SUSCRÍBETE — X% OFF" del Newsletter
// (barra lateral + modal, ver components/newsletter/NewsletterPromo.tsx).
// Único punto donde vive el porcentaje/título/imagen — ningún componente
// debe tener el número escrito aparte.
//
// discountPercentage sale de newsletter_settings (Supabase, ver
// 20260821000000_newsletter_first_purchase_discount.sql y Admin ->
// Promociones -> Newsletter) — exactamente como anticipaba el comentario
// original de este archivo. NewsletterPromo/NewsletterPromoBar/
// NewsletterPromoModal no cambian de props: siguen recibiendo el objeto
// completo (ahora importan su tipo de types/newsletter_promo.ts
// directamente, nunca de este archivo — ver ese archivo para el motivo).
//
// `email` viene de supabase.auth.getUser() ya resuelto en app/layout.tsx
// (no se vuelve a pedir sesión acá) — null para invitados, que siempre
// obtienen subscribed: false (ver NewsletterPromoConfig.subscribed).
export async function getNewsletterPromoConfig(email: string | null): Promise<NewsletterPromoConfig> {
  const [discountPercentage, subscriptionStatus] = await Promise.all([
    getNewsletterDiscountPercentage(),
    email ? getNewsletterSubscriptionStatus(email) : Promise.resolve(null),
  ])

  return {
    enabled: true,
    discountPercentage,
    title: 'SUSCRÍBETE',
    image: '/newsletter/promo-placeholder.jpg',
    subscribed: subscriptionStatus === 'confirmed',
  }
}
