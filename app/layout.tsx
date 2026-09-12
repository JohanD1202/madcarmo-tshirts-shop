import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'
import FloatingWhatsAppButton from '@/components/whatsapp/FloatingWhatsAppButton'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { CartDrawerProvider } from '@/contexts/CartDrawerContext'
import { NewsletterModalProvider } from '@/contexts/NewsletterModalContext'
import { SurveyModalProvider } from '@/contexts/SurveyModalContext'
import { ToastProvider } from '@/contexts/ToastContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { FavoritesProvider } from '@/contexts/FavoritesContext'
import CartDrawer from '@/components/cart/CartDrawer'
import NewsletterPromo from '@/components/newsletter/NewsletterPromo'
import SurveyModal from '@/components/survey/SurveyModal'
import SurveyPromoBar from '@/components/survey/SurveyPromoBar'
import { getHeaderNavData } from '@/lib/services/header_nav_service'
import { getSaleMenu } from '@/lib/services/sale_menu_service'
import { getActiveCampaign } from '@/lib/services/campaigns_service'
import { getNewsletterPromoConfig } from '@/lib/constants/newsletter_promo'
import { getCurrentUser, getProfileByUserId } from '@/lib/auth/get_current_user'
import { THEME_COOKIE_NAME } from '@/lib/constants/theme'
import { CONSENT_COOKIE_NAME, parseConsentCookieValue } from '@/lib/constants/consent'
import {
  GoogleTagManagerScript,
  GoogleTagManagerNoScript,
} from '@/components/analytics/GoogleTagManager'
import CookieBanner from '@/components/consent/CookieBanner'
import './globals.css'

const fredoka = Fredoka({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-fredoka',
})

export const metadata: Metadata = {
  title: {
    default: 'Madcarmo',
    template: '%s | Madcarmo',
  },
  description: 'Oversized streetwear',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Mismo check que app/mi-cuenta/layout.tsx: profiles.role === 'admin' vía
  // el cliente de sesión del servidor — solo decide si el link "Panel
  // Admin" se muestra en el Header, la autorización real sigue viviendo en
  // proxy.ts (bloquea /admin) y requireAdmin() (cada Server Action de admin).
  // getActiveCampaign() se resuelve acá (server-side, sin queries nuevas
  // desde el cliente) para alimentar la barra de contador y la decoración
  // del logo en TODO el sitio (ver Header.tsx) — no solo el Home.
  // getCurrentUser()/getProfileByUserId() están cacheadas por request (ver
  // get_current_user.ts): en una vista de /mi-cuenta/*, este layout raíz y
  // los layouts/páginas anidados comparten el mismo resultado en vez de
  // repetir auth.getUser()/profiles por separado.
  const [navData, saleMenu, activeCampaign, user] = await Promise.all([
    getHeaderNavData(),
    getSaleMenu(),
    getActiveCampaign(),
    getCurrentUser(),
  ])
  // getNewsletterPromoConfig necesita el email de `user` (para resolver
  // NewsletterPromoConfig.subscribed) — por eso corre después, no dentro del
  // Promise.all de arriba. Sigue en paralelo con la consulta de profile.role.
  const [{ data: profile }, newsletterPromoConfig] = await Promise.all([
    user ? getProfileByUserId(user.id) : Promise.resolve({ data: null }),
    getNewsletterPromoConfig(user?.email ?? null),
  ])
  const isAdmin = profile?.role === 'admin'

  // Tema leído server-side desde la cookie (única fuente de verdad, ver
  // lib/constants/theme.ts y contexts/ThemeContext.tsx): el HTML inicial ya
  // sale con la clase `dark` correcta cuando corresponde, sin ningún
  // <script> inline que la aplique después — así no hay nodo que una
  // extensión del navegador pueda interceptar antes de la hidratación, ni
  // diferencia entre servidor y cliente que reconciliar.
  const cookieStore = await cookies()
  const initialTheme = cookieStore.get(THEME_COOKIE_NAME)?.value === 'dark' ? 'dark' : 'light'
  // Estado del consentimiento de cookies leído server-side (misma idea que
  // el tema): el HTML inicial ya sabe si mostrar el aviso o no, sin parpadeo
  // para quien ya decidió. Ver components/consent/CookieBanner.tsx.
  const initialConsent = parseConsentCookieValue(cookieStore.get(CONSENT_COOKIE_NAME)?.value)

  return (
    // `suppressHydrationWarning` SOLO en <html>: algunas extensiones del
    // navegador de tipo "tag manager / analytics debugger" —Google Tag
    // Assistant y su Companion— inyectan el atributo
    // `data-tag-assistant-prod-present` directamente en <html> ANTES de que
    // React hidrate. El HTML que emite este layout es determinista: el
    // `className` sale únicamente de la cookie de tema leída server-side (sin
    // `Date.now()`, `Math.random()`, `typeof window` ni datos del navegador en
    // el render), y ese atributo NO aparece en ninguna parte del código del
    // proyecto (verificado con grep en todo el repo). React no puede impedir
    // que una extensión mute el DOM, así que se le indica que los atributos
    // propios de ESTE elemento pueden diferir entre servidor y cliente. El
    // flag es superficial: React sigue comparando `<body>` y todo el árbol
    // hijo con normalidad, no enmascara ningún otro posible mismatch.
    <html
      lang="es"
      className={initialTheme === 'dark' ? 'dark' : undefined}
      suppressHydrationWarning
    >
      <body className={`${fredoka.variable} font-sans flex min-h-screen flex-col`}>
        {/* Google Tag Manager (noscript) — debe ir inmediatamente después de
            la apertura de <body>, según las instrucciones oficiales. */}
        <GoogleTagManagerNoScript />
        {/* Google Tag Manager — bootstrap del contenedor (siembra de dataLayer
            + carga de gtm.js) vía `next/script` con estrategia
            `afterInteractive`. Instalación global única: vive solo aquí, en el
            layout raíz. */}
        <GoogleTagManagerScript />
        <ThemeProvider initialTheme={initialTheme}>
          <CartProvider>
            <ToastProvider>
              <FavoritesProvider>
                <CartDrawerProvider>
                  <NewsletterModalProvider>
                   <SurveyModalProvider>
                    {/* HEADER GLOBAL */}
                    <Header
                      navData={navData}
                      isAdmin={isAdmin}
                      activeCampaign={activeCampaign}
                      newsletterDiscountPercentage={newsletterPromoConfig.discountPercentage}
                      saleMenu={saleMenu}
                    />

                    {/* CONTENIDO DE CADA PÁGINA */}
                    <div className="flex-1">{children}</div>

                    {/* FOOTER GLOBAL */}
                    <Footer navData={navData} />

                    {/* BOTÓN FLOTANTE DE WHATSAPP */}
                    <FloatingWhatsAppButton />

                    {/* DRAWER LATERAL DEL CARRITO */}
                    <CartDrawer />

                    {/* BARRA LATERAL + MODAL DE PROMOCIÓN DEL NEWSLETTER */}
                    <NewsletterPromo config={newsletterPromoConfig} />

                    {/* ACCESO FLOTANTE (borde izquierdo, centrado vertical —
                        espejo del aviso lateral del Newsletter) + MODAL DE
                        ENCUESTA DE SATISFACCIÓN, montado una sola vez. Lo abre
                        cualquier trigger vía useSurveyModal() (barra flotante
                        y Centro de Ayuda -> "Encuesta"). */}
                    <SurveyPromoBar />
                    <SurveyModal />
                   </SurveyModalProvider>
                  </NewsletterModalProvider>
                </CartDrawerProvider>
              </FavoritesProvider>
            </ToastProvider>
          </CartProvider>
        </ThemeProvider>

        {/* AVISO DE COOKIES — barra inferior, no modal. No depende de ningún
            provider de arriba. */}
        <CookieBanner initialState={initialConsent} />
      </body>
    </html>
  )
}