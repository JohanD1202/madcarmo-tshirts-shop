'use client'

import { useState, useSyncExternalStore } from 'react'
import NewsletterPromoBar from './NewsletterPromoBar'
import NewsletterPromoModal from './NewsletterPromoModal'
import {
  subscribeNewsletterPromoDismissed,
  getNewsletterPromoDismissedSnapshot,
  getServerNewsletterPromoDismissedSnapshot,
  dismissNewsletterPromo,
} from '@/lib/newsletter/newsletter_promo_dismissed_store'
import type { NewsletterPromoConfig } from '@/lib/constants/newsletter_promo'

type NewsletterPromoProps = {
  config: NewsletterPromoConfig
}

// Orquesta la barra lateral + el modal de "SUSCRÍBETE — 20% OFF" (ver
// requisito de la tarea). Dos estados independientes a propósito (ver
// requisito "cerrar el modal no debe cerrar la barra"): `dismissed` (barra,
// persistido en localStorage vía newsletter_promo_dismissed_store, mismo
// patrón useSyncExternalStore que el carrito) y `modalOpen` (modal, solo en
// memoria — se resetea en cada carga, como cualquier modal normal). Montado
// una sola vez en app/layout.tsx, igual que CartDrawer/FloatingWhatsAppButton.
export default function NewsletterPromo({ config }: NewsletterPromoProps) {
  const dismissed = useSyncExternalStore(
    subscribeNewsletterPromoDismissed,
    getNewsletterPromoDismissedSnapshot,
    getServerNewsletterPromoDismissedSnapshot
  )
  const [modalOpen, setModalOpen] = useState(false)

  if (!config.enabled) return null

  return (
    <>
      {!dismissed && (
        <NewsletterPromoBar
          title={config.title}
          discountPercentage={config.discountPercentage}
          onOpen={() => setModalOpen(true)}
          onDismiss={dismissNewsletterPromo}
        />
      )}

      <NewsletterPromoModal open={modalOpen} onClose={() => setModalOpen(false)} config={config} />
    </>
  )
}
