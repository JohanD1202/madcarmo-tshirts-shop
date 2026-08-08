import type { Metadata } from 'next'
import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'
import FloatingWhatsAppButton from '@/components/whatsapp/FloatingWhatsAppButton'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { CartDrawerProvider } from '@/contexts/CartDrawerContext'
import { ToastProvider } from '@/contexts/ToastContext'
import CartDrawer from '@/components/cart/CartDrawer'
import { getHeaderNavData } from '@/lib/services/header_nav_service'
import { getActiveCampaign } from '@/lib/services/campaigns_service'
import { createClient } from '@/lib/supabase/server'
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

  return (
    <html lang="es">
      <body className={`${fredoka.variable} font-sans flex min-h-screen flex-col`}>
        <CartProvider>
          <ToastProvider>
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
            </CartDrawerProvider>
          </ToastProvider>
        </CartProvider>
      </body>
    </html>
  )
}