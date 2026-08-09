'use client'

import { CheckCircle2, X, XCircle } from 'lucide-react'
import type { Toast } from '@/types/toast'

type ToastViewportProps = {
  toasts: Toast[]
  onDismiss: (id: string) => void
}

export default function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 w-[min(320px,calc(100vw-3rem))]">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`
            flex items-center gap-2 rounded-xl px-4 py-3 text-sm shadow-lg
            ${toast.type === 'success' ? 'bg-black text-white dark:bg-gray-800' : 'bg-red-600 text-white'}
          `}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 size={18} className="shrink-0" />
          ) : (
            <XCircle size={18} className="shrink-0" />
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
