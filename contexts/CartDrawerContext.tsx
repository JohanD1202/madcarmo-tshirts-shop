'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'

type CartDrawerContextValue = {
  isOpen: boolean
  open: () => void
  close: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

const CartDrawerContext = createContext<CartDrawerContextValue | null>(null)

export function CartDrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const open = useCallback(() => setIsOpen(true), [])

  const close = useCallback(() => {
    setIsOpen(false)
    // preventScroll: devolver el foco al ícono del carrito (accesibilidad,
    // ver CartIcon.tsx) no debe mover el scroll de la página — el
    // comportamiento por defecto de focus() la lleva al inicio si el ícono
    // no está ya en el viewport.
    triggerRef.current?.focus({ preventScroll: true })
  }, [])

  const value = useMemo<CartDrawerContextValue>(
    () => ({ isOpen, open, close, triggerRef }),
    [isOpen, open, close]
  )

  return <CartDrawerContext.Provider value={value}>{children}</CartDrawerContext.Provider>
}

export function useCartDrawer(): CartDrawerContextValue {
  const context = useContext(CartDrawerContext)
  if (!context) throw new Error('useCartDrawer debe usarse dentro de un CartDrawerProvider')
  return context
}
