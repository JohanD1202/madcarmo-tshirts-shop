'use client'

type ConfirmDialogProps = {
  open: boolean
  title: string
  // ReactNode (no solo string): permite contenido estructurado, ej. los
  // pares "Estado actual"/"Nuevo estado" de OrderStatusManager, sin crear un
  // diálogo de confirmación paralelo solo para eso.
  description?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  pending?: boolean
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  pending = false,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg w-full max-w-sm p-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <div className="text-sm text-gray-600 dark:text-gray-400 mt-2">{description}</div>}

        <div className="flex justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={`px-4 py-2 rounded-lg text-sm text-white transition disabled:opacity-50 ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-black hover:bg-gray-800'
            }`}
          >
            {pending ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
