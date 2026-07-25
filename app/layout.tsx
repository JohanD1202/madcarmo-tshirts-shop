import type { Metadata } from 'next'
import Header from '@/components/layout/Header'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { CartDrawerProvider } from '@/contexts/CartDrawerContext'
import { ToastProvider } from '@/contexts/ToastContext'
import CartDrawer from '@/components/cart/CartDrawer'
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es">
      <body className={`${fredoka.variable} font-sans`}>
        <CartProvider>
          <ToastProvider>
            <CartDrawerProvider>
              {/* HEADER GLOBAL */}
              <Header />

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