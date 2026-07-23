import type { Metadata } from 'next'
import Header from '@/components/layout/Header'
import { Fredoka } from 'next/font/google'
import { CartProvider } from '@/contexts/CartContext'
import { ToastProvider } from '@/contexts/ToastContext'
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
            {/* HEADER GLOBAL */}
            <Header />

            {/* CONTENIDO DE CADA PÁGINA */}
            {children}
          </ToastProvider>
        </CartProvider>
      </body>
    </html>
  )
}