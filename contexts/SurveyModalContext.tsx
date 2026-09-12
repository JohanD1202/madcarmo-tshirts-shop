'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'

type SurveyModalContextValue = {
  isOpen: boolean
  open: () => void
  close: () => void
}

const SurveyModalContext = createContext<SurveyModalContextValue | null>(null)

// Mismo patrón EXACTO que NewsletterModalContext / CartDrawerContext: estado
// compartido para que cualquier trigger (hoy: Centro de Ayuda -> "Encuesta";
// a futuro: cualquier otra ubicación) abra el MISMO modal, montado una sola
// vez por components/survey/SurveyModal.tsx en app/layout.tsx. Así nunca hay
// dos implementaciones del formulario.
export function SurveyModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])

  const value = useMemo<SurveyModalContextValue>(
    () => ({ isOpen, open, close }),
    [isOpen, open, close]
  )

  return <SurveyModalContext.Provider value={value}>{children}</SurveyModalContext.Provider>
}

export function useSurveyModal(): SurveyModalContextValue {
  const context = useContext(SurveyModalContext)
  if (!context) throw new Error('useSurveyModal debe usarse dentro de un SurveyModalProvider')
  return context
}
