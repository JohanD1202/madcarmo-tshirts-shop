import type { Metadata } from 'next'
import Header from '@/components/layout/Header'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { CartDrawerProvider } from '@/contexts/CartDrawerContext'
import { ToastProvider } from '@/contexts/ToastContext'
import CartDrawer from '@/components/cart/CartDrawer'
import { getHeaderNavData } from '@/lib/services/header_nav_service'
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
  const navData = await getHeaderNavData()

  return (
    <html lang="es">
      <body className={`${fredoka.variable} font-sans`}>
        <CartProvider>
          <ToastProvider>
            <CartDrawerProvider>
              {/* HEADER GLOBAL */}
              <Header navData={navData} />

              {/* CONTENIDO DE CADA PÁGINA */}
              {children}

              {/* DRAWER LATERAL DEL CARRITO */}
              <CartDrawer />
            </CartDrawerProvider>
          </ToastProvider>
        </CartProvider>
      </body>
    </html>
  )
}