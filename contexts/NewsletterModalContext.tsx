'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'

type NewsletterModalContextValue = {
  isOpen: boolean
  open: () => void
  close: () => void
}

const NewsletterModalContext = createContext<NewsletterModalContextValue | null>(null)

// Mismo patrón que CartDrawerContext: estado compartido para que cualquier
// trigger (AnnouncementBar, NewsletterPromoBar, el auto-open al cargar el
// sitio) abra el mismo modal, montado una sola vez por NewsletterPromo.tsx
// en app/layout.tsx.
export function NewsletterModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])

  const value = useMemo<NewsletterModalContextValue>(() => ({ isOpen, open, close }), [isOpen, open, close])

  return <NewsletterModalContext.Provider value={value}>{children}</NewsletterModalContext.Provider>
}

export function useNewsletterModal(): NewsletterModalContextValue {
  const context = useContext(NewsletterModalContext)
  if (!context) throw new Error('useNewsletterModal debe usarse dentro de un NewsletterModalProvider')
  return context
}
