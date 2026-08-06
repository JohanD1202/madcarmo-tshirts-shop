import WhatsAppIcon from '@/components/icons/WhatsAppIcon'
import { getWhatsAppLink } from '@/lib/utils/whatsapp'

// Componente de servidor puro (sin hooks: solo un <a> estático) — visible
// en toda la tienda porque se monta una única vez en app/layout.tsx, fuera
// del árbol de cada página. z-40: por debajo de ToastViewport (z-[100], fixed
// bottom-6 right-6 también) para que un toast nunca quede tapado por este
// botón, y por debajo de los modales (z-50) del panel admin.
export default function FloatingWhatsAppButton() {
  return (
    <a
      href={getWhatsAppLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp"
      className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105 hover:shadow-xl sm:bottom-6 sm:right-6"
    >
      <WhatsAppIcon size={30} />
    </a>
  )
}
