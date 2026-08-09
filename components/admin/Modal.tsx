'use client'

import { X } from 'lucide-react'

type ModalProps = {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  footer?: React.ReactNode
  size?: 'md' | 'lg'
}

// Cascarón genérico de modal — mismo lenguaje visual que ya usaban
// ColorPickerModal/ConfirmDialog (overlay bg-black/40, panel blanco
// redondeado, cierre al click afuera o en la X) extraído acá para no
// repetir esa chrome en cada modal de override individual de Carga Masiva
// (precio/variantes/promoción/categoría-género-etiquetas, ver
// BulkTshirtPriceModal/BulkTshirtVariantsModal/BulkTshirtPromotionModal/
// BulkTshirtCategoryModal). No existía un modal genérico antes de esto: los
// dos modales previos (ColorPickerModal, ConfirmDialog) son de propósito
// específico y no se prestan para contenido arbitrario.
export default function Modal({ open, title, onClose, children, footer, size = 'md' }: ModalProps) {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className={`bg-white dark:bg-gray-900 rounded-2xl shadow-lg w-full p-6 max-h-[85vh] overflow-y-auto ${
          size === 'lg' ? 'max-w-lg' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-black dark:text-gray-500 dark:hover:text-gray-100 transition" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {children}

        {footer && <div className="flex items-center justify-end gap-3 mt-6">{footer}</div>}
      </div>
    </div>
  )
}
