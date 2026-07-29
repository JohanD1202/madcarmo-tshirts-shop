'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { APPAREL_COLOR_PALETTE } from '@/lib/constants/color_palette'
import { SIZE_ORDER } from '@/lib/constants/size_order'

type ColorPickerModalProps = {
  open: boolean
  // Nombres de colores ya presentes en el formulario (case-insensitive),
  // para no crear dos veces el mismo color comercial.
  existingNames: string[]
  onCancel: () => void
  onConfirm: (input: { name: string; hex: string; size: string }) => void
}

// Selector de color para variantes personalizadas: paleta orientada a ropa
// (no RGB/CMYK) + nombre comercial editable — ver lib/constants/color_palette.ts.
// Sigue el flujo pedido: elegir/crear el color, elegir talla, agregar.
export default function ColorPickerModal({ open, existingNames, onCancel, onConfirm }: ColorPickerModalProps) {
  const [hex, setHex] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [size, setSize] = useState('')
  const [error, setError] = useState('')

  if (!open) return null

  function reset() {
    setHex(null)
    setName('')
    setSize('')
    setError('')
  }

  function handleClose() {
    reset()
    onCancel()
  }

  function handlePick(swatch: { name: string; hex: string }) {
    setHex(swatch.hex)
    if (!name.trim()) setName(swatch.name)
  }

  function handleConfirm() {
    const trimmedName = name.trim()

    if (!hex) return setError('Elige un color de la paleta')
    if (!trimmedName) return setError('Asigna un nombre comercial al color')
    if (!size) return setError('Selecciona una talla')
    if (existingNames.some((n) => n.trim().toLowerCase() === trimmedName.toLowerCase())) {
      return setError('Ya existe un color con ese nombre')
    }

    onConfirm({ name: trimmedName, hex, size })
    reset()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={handleClose}
    >
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Nuevo color</h2>
          <button type="button" onClick={handleClose} className="text-gray-400 hover:text-black transition" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

        <label className="block text-sm font-medium mb-2">Elige un color</label>
        <div className="grid grid-cols-6 gap-2 mb-4">
          {APPAREL_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.name}
              onClick={() => handlePick(swatch)}
              className={`w-8 h-8 rounded-full border-2 transition ${
                hex === swatch.hex ? 'border-black scale-110' : 'border-gray-200'
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>

        <label className="block text-sm font-medium mb-2">Nombre comercial</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Verde militar"
          className="w-full border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm mb-4"
        />

        <label className="block text-sm font-medium mb-2">Talla</label>
        <select
          value={size}
          onChange={(e) => setSize(e.target.value)}
          className="w-full border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm bg-white mb-6"
        >
          <option value="">Selecciona...</option>
          {SIZE_ORDER.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={handleClose} className="px-4 py-2 rounded-lg text-sm border hover:bg-gray-50 transition">
            Cancelar
          </button>
          <button type="button" onClick={handleConfirm} className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition">
            Agregar
          </button>
        </div>
      </div>
    </div>
  )
}
