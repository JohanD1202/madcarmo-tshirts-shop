'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { APPAREL_COLOR_PALETTE } from '@/lib/constants/color_palette'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { formatColorName } from '@/lib/utils/format_color_name'
import SizeSelector from '@/components/ui/SizeSelector'

type ColorPickerModalProps = {
  open: boolean
  // Nombres de colores ya presentes en el formulario (case-insensitive),
  // para no crear dos veces el mismo color comercial.
  existingNames: string[]
  onCancel: () => void
  onConfirm: (input: { name: string; hex: string; sizes: string[] }) => void
}

// Selector de color para variantes personalizadas: paleta orientada a ropa
// (no RGB/CMYK) + nombre comercial editable — ver lib/constants/color_palette.ts.
// Al cambiar el swatch elegido, el nombre sugerido se actualiza automático
// (el admin sigue pudiendo escribir el suyo después). Tallas con el mismo
// patrón de checkbox que la grilla principal — se pueden marcar varias a la
// vez y se crean todas juntas.
export default function ColorPickerModal({ open, existingNames, onCancel, onConfirm }: ColorPickerModalProps) {
  const [hex, setHex] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [sizes, setSizes] = useState<string[]>([])
  const [error, setError] = useState('')

  if (!open) return null

  function reset() {
    setHex(null)
    setName('')
    setSizes([])
    setError('')
  }

  function handleClose() {
    reset()
    onCancel()
  }

  function handlePick(swatch: { name: string; hex: string }) {
    // Solo resincroniza el nombre cuando realmente cambia el color elegido
    // — reclickear el mismo swatch no debe pisar un nombre ya editado a mano.
    if (swatch.hex !== hex) setName(swatch.name)
    setHex(swatch.hex)
  }

  function toggleSize(size: string) {
    setSizes((prev) => (prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]))
  }

  function handleConfirm() {
    const trimmedName = name.trim()

    if (!hex) return setError('Elige un color de la paleta')
    if (!trimmedName) return setError('Asigna un nombre comercial al color')
    if (sizes.length === 0) return setError('Selecciona al menos una talla')
    if (existingNames.some((n) => n.trim().toLowerCase() === trimmedName.toLowerCase())) {
      return setError('Ya existe un color con ese nombre')
    }

    // Se guarda siempre en Title Case ("azul marino" -> "Azul Marino"), sin
    // importar cómo lo haya escrito el admin.
    onConfirm({ name: formatColorName(trimmedName), hex, sizes })
    reset()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={handleClose}
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Nuevo color</h2>
          <button type="button" onClick={handleClose} className="text-gray-400 hover:text-black dark:text-gray-500 dark:hover:text-gray-100 transition" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {error && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}

        <label className="block text-sm font-medium mb-2">Elige un color</label>
        <div className="grid grid-cols-6 gap-2 mb-4">
          {APPAREL_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.name}
              onClick={() => handlePick(swatch)}
              className={`w-8 h-8 rounded-full border-2 transition ${
                hex === swatch.hex ? 'border-black dark:border-gray-100 scale-110' : 'border-gray-200 dark:border-gray-700'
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
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm mb-4"
        />

        <label className="block text-sm font-medium mb-2">Tallas</label>
        <div className="mb-6">
          <SizeSelector sizes={SIZE_ORDER} isSelected={(s) => sizes.includes(s)} onSelect={toggleSize} />
        </div>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={handleClose} className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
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
