'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Toast, ToastPosition, ToastType } from '@/types/toast'
import ToastViewport from '@/components/ui/ToastViewport'

const TOAST_DURATION_MS = 2500

type ToastContextValue = {
  showToast: (message: ReactNode, type?: ToastType, position?: ToastPosition) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback(
    (message: ReactNode, type: ToastType = 'success', position: ToastPosition = 'bottom-right') => {
      const id = `toast-${nextId.current++}`
      setToasts((current) => [...current, { id, message, type, position }])
      setTimeout(() => dismissToast(id), TOAST_DURATION_MS)
    },
    [dismissToast]
  )

  const value = useMemo<ToastContextValue>(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast debe usarse dentro de un ToastProvider')
  return context
}
