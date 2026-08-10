'use client'

import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import type { Toast, ToastPosition } from '@/types/toast'

type ToastViewportProps = {
  toasts: Toast[]
  onDismiss: (id: string) => void
}

const POSITION_CLASSNAME: Record<ToastPosition, string> = {
  'bottom-right': 'bottom-6 right-6',
  'bottom-left': 'bottom-6 left-6',
}

function ToastGroup({ position, toasts, onDismiss }: { position: ToastPosition; toasts: Toast[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null

  return (
    <div className={`fixed ${POSITION_CLASSNAME[position]} z-[100] flex flex-col gap-2 w-[min(320px,calc(100vw-3rem))]`}>
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`
            flex items-center gap-2 rounded-xl px-4 py-3 text-sm shadow-lg
            ${toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-black text-white dark:bg-gray-800'}
          `}
        >
          {toast.type === 'error' ? (
            <XCircle size={18} className="shrink-0" />
          ) : toast.type === 'info' ? (
            <Info size={18} className="shrink-0" />
          ) : (
            <CheckCircle2 size={18} className="shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => onDismiss(toast.id)}
            className="shrink-0 opacity-70 hover:opacity-100 transition"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}

export default function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null

  const byPosition = (position: ToastPosition) => toasts.filter((toast) => toast.position === position)

  return (
    <>
      <ToastGroup position="bottom-right" toasts={byPosition('bottom-right')} onDismiss={onDismiss} />
      <ToastGroup position="bottom-left" toasts={byPosition('bottom-left')} onDismiss={onDismiss} />
    </>
  )
}
