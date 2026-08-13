import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'
import FloatingWhatsAppButton from '@/components/whatsapp/FloatingWhatsAppButton'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { CartDrawerProvider } from '@/contexts/CartDrawerContext'
import { ToastProvider } from '@/contexts/ToastContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { FavoritesProvider } from '@/contexts/FavoritesContext'
import CartDrawer from '@/components/cart/CartDrawer'
import NewsletterPromo from '@/components/newsletter/NewsletterPromo'
import { getHeaderNavData } from '@/lib/services/header_nav_service'
import { getActiveCampaign } from '@/lib/services/campaigns_service'
import { getNewsletterPromoConfig } from '@/lib/constants/newsletter_promo'
import { createClient } from '@/lib/supabase/server'
import { THEME_COOKIE_NAME } from '@/lib/constants/theme'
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
  const supabase = await createClient()

  // Mismo check que app/mi-cuenta/layout.tsx: profiles.role === 'admin' vía
  // el cliente de sesión del servidor — solo decide si el link "Panel
  // Admin" se muestra en el Header, la autorización real sigue viviendo en
  // proxy.ts (bloquea /admin) y requireAdmin() (cada Server Action de admin).
  // getActiveCampaign() se resuelve acá (server-side, sin queries nuevas
  // desde el cliente) para alimentar la barra de contador y la decoración
  // del logo en TODO el sitio (ver Header.tsx) — no solo el Home.
  const [navData, activeCampaign, { data: { user } }] = await Promise.all([
    getHeaderNavData(),
    getActiveCampaign(),
    supabase.auth.getUser(),
  ])
  const { data: profile } = user
    ? await supabase.from('profiles').select('role').eq('id', user.id).single()
    : { data: null }
  const isAdmin = profile?.role === 'admin'

  // Tema leído server-side desde la cookie (única fuente de verdad, ver
  // lib/constants/theme.ts y contexts/ThemeContext.tsx): el HTML inicial ya
  // sale con la clase `dark` correcta cuando corresponde, sin ningún
  // <script> inline que la aplique después — así no hay nodo que una
  // extensión del navegador pueda interceptar antes de la hidratación, ni
  // diferencia entre servidor y cliente que reconciliar.
  const cookieStore = await cookies()
  const initialTheme = cookieStore.get(THEME_COOKIE_NAME)?.value === 'dark' ? 'dark' : 'light'

  // Config estática por ahora (ver lib/constants/newsletter_promo.ts) —
  // resuelta acá, server-side, y pasada como prop, exactamente igual que
  // activeCampaign arriba. El día que exista Admin -> Promociones del
  // Newsletter, getNewsletterPromoConfig() pasa a leer de Supabase (y a ser
  // async, sumándose al Promise.all de arriba) sin que NewsletterPromo ni
  // sus hijos cambien: ya reciben la config completa como prop.
  const newsletterPromoConfig = getNewsletterPromoConfig()

  return (
    <html lang="es" className={initialTheme === 'dark' ? 'dark' : undefined}>
      <body className={`${fredoka.variable} font-sans flex min-h-screen flex-col`}>
        <ThemeProvider initialTheme={initialTheme}>
          <CartProvider>
            <ToastProvider>
              <FavoritesProvider>
                <CartDrawerProvider>
                  {/* HEADER GLOBAL */}
                  <Header navData={navData} isAdmin={isAdmin} activeCampaign={activeCampaign} />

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
                </CartDrawerProvider>
              </FavoritesProvider>
            </ToastProvider>
          </CartProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}