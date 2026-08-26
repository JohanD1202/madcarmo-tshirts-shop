'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { X } from 'lucide-react'
import { SIZE_GUIDES, type SizeGuideKey } from '@/lib/constants/size_guide_data'
import type { SizeGuideDisplayKind } from '@/lib/tshirts/size_guide_kind'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type SizeGuideModalProps = {
  open: boolean
  onClose: () => void
  // 'unisex' habilita el selector Hombre/Mujer (por defecto Hombre);
  // 'hombre'/'mujer' muestran esa única guía sin selector.
  kind: SizeGuideDisplayKind
}

// Modal informativo de "Guía de Tallas" — mismo lenguaje visual y mismo
// patrón de foco/Escape/scroll-lock que NewsletterPromoModal.tsx (el modal
// genérico en components/admin/Modal.tsx es de uso exclusivo del panel
// Admin, no del storefront). Un único componente para las 4 guías: solo
// cambia qué entrada de lib/constants/size_guide_data.ts pinta, nunca
// duplica el layout imagen+texto+tabla.
export default function SizeGuideModal({ open, onClose, kind }: SizeGuideModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const defaultGuide: SizeGuideKey = kind === 'mujer' ? 'mujer' : 'hombre'
  const [selectedGuide, setSelectedGuide] = useState<SizeGuideKey>(defaultGuide)

  // Spec Unisex: "al cerrar y volver a abrir, puede volver a Hombre por
  // defecto" — se resetea al cerrar (no al abrir) para que el próximo open
  // ya arranque en Hombre, sin tocar el estado desde el cuerpo del render
  // ni desde un efecto (ambos casos disparan reglas de react-hooks contra
  // ajustar estado fuera de un handler de evento). handleClose reemplaza a
  // `onClose` en los 3 disparadores de cierre (click afuera, X, Escape).
  const handleClose = useCallback(() => {
    onClose()
    setSelectedGuide(defaultGuide)
  }, [onClose, defaultGuide])

  useEffect(() => {
    if (!open) return

    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        handleClose()
        return
      }

      if (event.key !== 'Tab' || !panel) return

      const focusableItems = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (focusableItems.length === 0) return

      const first = focusableItems[0]
      const last = focusableItems[focusableItems.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, handleClose])

  useEffect(() => {
    if (!open) return

    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  const guide = SIZE_GUIDES[selectedGuide]

  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        onClick={handleClose}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 motion-reduce:transition-none ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* overflow-y-auto vive en este contenedor externo, no en el que
          centra (ver min-h-full + flex items-center más abajo): centrar con
          flex/grid y poner el scroll en el MISMO elemento dificulta llegar
          al contenido que se desborda por arriba cuando el modal es más
          alto que el viewport (el scroll queda "atascado" en 0 aunque el
          contenido siga cortado) — con min-h-full el wrapper interno crece
          más allá del 100% apenas el contenido no entra, y ahí sí es el
          contenedor externo el que scrollea con normalidad. */}
      <div className="absolute inset-0 overflow-y-auto p-4">
        <div className="flex min-h-full items-center justify-center">
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="size-guide-title"
            tabIndex={-1}
            className={`relative w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl outline-none transition-all duration-300 ease-out motion-reduce:transition-none dark:bg-gray-900 sm:p-8 ${
              open ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-95 opacity-0'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Cerrar"
              onClick={handleClose}
              className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-gray-500 shadow transition hover:text-black dark:bg-gray-800/90 dark:text-gray-300 dark:hover:text-white"
            >
              <X size={16} />
            </button>

            <div>
              <h2 id="size-guide-title" className="text-center text-xl font-semibold text-black dark:text-white">
                ¿Cómo obtengo mis medidas?
              </h2>

              {kind === 'unisex' && (
                <div className="mt-4 flex justify-center">
                  <label className="flex items-center gap-2 text-sm">
                    <span className="sr-only">Guía de tallas para</span>
                    <select
                      value={selectedGuide}
                      onChange={(e) => setSelectedGuide(e.target.value as SizeGuideKey)}
                      className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:focus:ring-white"
                    >
                      <option value="hombre">Hombre</option>
                      <option value="mujer">Mujer</option>
                    </select>
                  </label>
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-1 items-start gap-6 md:grid-cols-2 md:gap-8">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800">
                <Image
                  src={guide.image.src}
                  alt={guide.image.alt}
                  fill
                  sizes="(max-width: 768px) 100vw, 400px"
                  className="object-contain"
                />
              </div>

              <div className="flex flex-col gap-4">
                {guide.measurements.map((measurement) => (
                  <div key={measurement.title}>
                    <p className="text-sm font-medium text-black dark:text-white">{measurement.title}</p>
                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{measurement.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-8">
              <p className="text-center text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {guide.table.title}
              </p>
              {/* table-auto (nunca w-full): el ancho se ajusta al contenido
                  para que las columnas no queden estiradas, y mx-auto la
                  centra dentro del wrapper. Padding UNIFORME (px-5) en TODAS
                  las celdas — no pr-4 en la primera columna y pl-4 en el
                  resto (como estaba antes), que sumaba el padding de dos
                  celdas vecinas y dejaba ese espacio el doble de ancho que
                  el resto — así el espacio entre columnas queda parejo en
                  toda la tabla. overflow-x-auto es solo la red de seguridad
                  para pantallas extremadamente angostas; en el resto de los
                  casos la tabla ya entra completa y centrada, sin scroll. */}
              <div className="mt-3 overflow-x-auto">
                <table className="mx-auto table-auto border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700">
                      <th className="px-5 py-2 text-center font-medium text-black dark:text-white">Talla</th>
                      {guide.table.columns.map((column) => (
                        <th key={column.key} className="px-5 py-2 text-center font-medium text-black dark:text-white">
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {guide.table.rows.map((row) => (
                      <tr key={row.size} className="border-b border-gray-100 dark:border-gray-800">
                        <td className="px-5 py-2 text-center text-gray-700 dark:text-gray-300">{row.size}</td>
                        {guide.table.columns.map((column) => (
                          <td key={column.key} className="px-5 py-2 text-center text-gray-700 dark:text-gray-300">
                            {row.values[column.key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
