'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { Loader2, X, Check } from 'lucide-react'
import { resolvePromotionProductAction } from '@/lib/actions/admin_promotions_actions'

export type PromotionProductRef = { refId: string; name: string; reference: string }

type PromotionProductReferencePickerProps = {
  productType: 'tshirt' | 'cap'
  selected: PromotionProductRef[]
  allSelected: boolean
  onAdd: (item: PromotionProductRef) => void
  onRemove: (refId: string) => void
  onToggleAll: (checked: boolean) => void
}

const DEBOUNCE_MS = 400
const PLACEHOLDER_IMAGE = '/images/placeholder-product.png'

type Resolved = { id: string; name: string; reference: string; imageUrl: string | null }

// "Aplicar a Camiseta" / "Aplicar a Gorra" del editor de promociones: NO
// persiste nada — solo edita la selección temporal (el PromotionForm padre
// guarda todo al pulsar "Guardar", ver punto 19 de la tarea). Reutiliza
// resolvePromotionProductAction (mismo getTshirtByReference/getCapByReference
// que el picker de Combos) para validar la referencia en vivo antes de
// mostrar la card de confirmación con Cancelar/Añadir.
export default function PromotionProductReferencePicker({
  productType,
  selected,
  allSelected,
  onAdd,
  onRemove,
  onToggleAll,
}: PromotionProductReferencePickerProps) {
  const nounSingular = productType === 'tshirt' ? 'camiseta' : 'gorra'
  const nounPlural = productType === 'tshirt' ? 'camisetas' : 'gorras'
  const placeholder = productType === 'tshirt' ? 'MDC-0001' : 'MDCG-0001'

  const [input, setInput] = useState('')
  const [status, setStatus] = useState<'idle' | 'pending' | 'resolved' | 'invalid'>('idle')
  const [candidate, setCandidate] = useState<Resolved | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const alreadySelected = candidate ? selected.some((s) => s.refId === candidate.id) : false

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function handleInputChange(value: string) {
    setInput(value)
    setCandidate(null)
    if (timer.current) clearTimeout(timer.current)

    const trimmed = value.trim()
    if (!trimmed) {
      setStatus('idle')
      return
    }

    setStatus('pending')
    timer.current = setTimeout(() => {
      void resolvePromotionProductAction(trimmed, productType).then((result) => {
        // Descarta la respuesta si el input siguió cambiando.
        setInput((current) => {
          if (current.trim() !== trimmed) return current
          if (result) {
            setCandidate(result)
            setStatus('resolved')
          } else {
            setCandidate(null)
            setStatus('invalid')
          }
          return current
        })
      })
    }, DEBOUNCE_MS)
  }

  function handleAdd() {
    if (!candidate || alreadySelected) return
    onAdd({ refId: candidate.id, name: candidate.name, reference: candidate.reference })
    setInput('')
    setCandidate(null)
    setStatus('idle')
  }

  function handleCancel() {
    setInput('')
    setCandidate(null)
    setStatus('idle')
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={(e) => onToggleAll(e.target.checked)}
          className="rounded"
        />
        Aplicar a todas las {nounPlural}
      </label>

      {allSelected ? (
        <p className="text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
          La promoción aplica a <span className="font-medium">todas las {nounPlural}</span>.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={placeholder}
              className="flex-1 border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 uppercase placeholder:normal-case"
            />
            {status === 'pending' && <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500 shrink-0" />}
          </div>

          {status === 'invalid' && (
            <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
              <X size={12} /> No existe ninguna {nounSingular} con esa referencia
            </p>
          )}

          {status === 'resolved' && candidate && alreadySelected && (
            <p className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
              <Check size={12} /> Esta {nounSingular} ya está seleccionada
            </p>
          )}

          {status === 'resolved' && candidate && !alreadySelected && (
            <div className="border dark:border-gray-700 rounded-xl p-3 flex items-center gap-3">
              <Image
                src={candidate.imageUrl ?? PLACEHOLDER_IMAGE}
                alt={candidate.name}
                width={56}
                height={56}
                className="w-14 h-14 rounded-lg object-cover bg-gray-100 dark:bg-gray-800 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{candidate.name}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{candidate.reference}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="border dark:border-gray-700 px-3 py-1.5 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="bg-black text-white px-3 py-1.5 rounded-lg text-sm hover:bg-gray-800 transition"
                >
                  Añadir
                </button>
              </div>
            </div>
          )}

          {selected.length > 0 && (
            <ul className="flex flex-col gap-2">
              {selected.map((item) => (
                <li
                  key={item.refId}
                  className="flex items-center justify-between text-sm bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2"
                >
                  <span className="min-w-0 truncate">
                    {item.name} <span className="text-gray-400 dark:text-gray-500">— {item.reference}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(item.refId)}
                    className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-500 transition shrink-0"
                    aria-label={`Quitar ${item.reference}`}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
