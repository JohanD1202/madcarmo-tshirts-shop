import type { Metadata } from 'next'
import HelpCenterView from '@/components/help/HelpCenterView'

export const metadata: Metadata = {
  title: 'Centro de Ayuda',
  description:
    'Encuentra ayuda sobre tus pedidos, devoluciones, guía de tallas, rastreo y tu cuenta en Madcarmo.',
}

export default function CentroDeAyudaPage() {
  return <HelpCenterView />
}
