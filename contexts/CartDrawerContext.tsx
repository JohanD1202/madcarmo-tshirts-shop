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
    triggerRef.current?.focus()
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
