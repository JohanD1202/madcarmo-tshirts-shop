'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { Loader2, X, Check, AlertTriangle } from 'lucide-react'
import type { Promotion, PromotionDiscountType } from '@/types/database'
import {
  resolvePromotionProductAction,
  resolveExistingProductPromotionsAction,
  type ExistingProductPromotion,
} from '@/lib/actions/admin_promotions_actions'
import { computeDiscountedPrice, formatDiscountLabel } from '@/lib/pricing/promotion_pricing'

export type PromotionProductRef = { refId: string; name: string; reference: string }

type PromotionProductReferencePickerProps = {
  productType: 'tshirt' | 'cap' | 'combo'
  selected: PromotionProductRef[]
  onAdd: (item: PromotionProductRef) => void
  onRemove: (refId: string) => void
  // Descuento de la promoción que se está configurando — para calcular el
  // "precio nuevo" en la card de confirmación con la MISMA lógica del
  // storefront (computeDiscountedPrice). No es una fórmula nueva.
  discountType: PromotionDiscountType
  discountValue: number
  // "Aplicar a todas las {camisetas|gorras}". Ausente para Combos (no existe
  // applies_to_all_combos): el checkbox no se muestra.
  allSelected?: boolean
  onToggleAll?: (checked: boolean) => void
  // Modo edición: id de la promoción que se está editando. El aviso "ya está
  // en otra promoción" la excluye (no cuenta como "otra"). Ausente en "crear".
  currentPromotionId?: string
}

const DEBOUNCE_MS = 400
const PLACEHOLDER_IMAGE = '/images/placeholder-product.png'

type Resolved = { id: string; name: string; reference: string; imageUrl: string | null; price: number }

const NOUNS: Record<PromotionProductReferencePickerProps['productType'], { singular: string; plural: string; placeholder: string }> = {
  tshirt: { singular: 'camiseta', plural: 'camisetas', placeholder: 'MDC-0001' },
  cap: { singular: 'gorra', plural: 'gorras', placeholder: 'MDCG-0001' },
  combo: { singular: 'combo', plural: 'combos', placeholder: 'COMBO-MDC-0001' },
}

function formatCOP(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')}`
}

// "Aplicar a Camiseta / Gorra / Combo" del editor de promociones: NO
// persiste nada — solo edita la selección temporal (el PromotionForm padre
// guarda todo al pulsar "Guardar", ver puntos 5 y 19 de la tarea). Reutiliza
// resolvePromotionProductAction (getTshirtByReference/getCapByReference/
// getComboByReference) para validar la referencia en vivo y computeDiscountedPrice
// (misma función que usa toda la tienda) para el precio anterior/nuevo/descuento.
export default function PromotionProductReferencePicker({
  productType,
  selected,
  onAdd,
  onRemove,
  discountType,
  discountValue,
  allSelected = false,
  onToggleAll,
  currentPromotionId,
}: PromotionProductReferencePickerProps) {
  const { singular, plural, placeholder } = NOUNS[productType]

  const [input, setInput] = useState('')
  const [status, setStatus] = useState<'idle' | 'pending' | 'resolved' | 'invalid'>('idle')
  const [candidate, setCandidate] = useState<Resolved | null>(null)
  // Promociones vigentes que YA afectan al candidato resuelto (aviso
  // informativo, ver "Aviso de promociones existentes"). No bloquea "Añadir".
  const [existingPromos, setExistingPromos] = useState<ExistingProductPromotion[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const alreadySelected = candidate ? selected.some((s) => s.refId === candidate.id) : false

  // Precio con la promoción que se está configurando aplicada — mismo
  // cálculo que el storefront (una promoción sintética "de preview" con el
  // tipo/valor actuales del formulario; computeDiscountedPrice solo lee
  // discount_type/discount_value).
  const previewPromotion = {
    discount_type: discountType,
    discount_value: Number.isFinite(discountValue) ? discountValue : 0,
  } as Promotion
  const pricing = candidate ? computeDiscountedPrice(candidate.price, [previewPromotion]) : null

  // --- Aviso "este producto ya está en otra promoción" (solo informativo) ---
  const nounDemostrative = productType === 'tshirt' ? 'Esta camiseta' : productType === 'cap' ? 'Esta gorra' : 'Este combo'
  const newPromotionLabel = formatDiscountLabel(previewPromotion)
  const newIsPriceDiscount = discountType === 'percentage' || discountType === 'fixed_amount'
  // Descuento efectivo si se añade esta promoción: computeDiscountedPrice ya
  // elige el de menor precio final entre TODAS las vigentes (no acumula) —
  // exactamente la misma regla que la tienda y el checkout. No se calcula
  // nada aparte.
  const combinedPricing =
    candidate && existingPromos.length > 0
      ? computeDiscountedPrice(candidate.price, [
          ...existingPromos.map(
            (p) => ({ discount_type: p.discountType, discount_value: p.discountValue }) as Promotion
          ),
          previewPromotion,
        ])
      : null
  const effectiveLabel = combinedPricing?.discountLabel ?? (combinedPricing?.freeShipping ? 'Envío gratis' : null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function handleInputChange(value: string) {
    setInput(value)
    setCandidate(null)
    setExistingPromos([])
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
            // Aviso informativo: qué promociones vigentes ya afectan a este
            // producto (misma fuente de verdad que la tienda). Se descarta si
            // el input cambió mientras tanto.
            void resolveExistingProductPromotionsAction(result.id, productType, currentPromotionId).then((promos) => {
              setInput((now) => {
                if (now.trim() === trimmed) setExistingPromos(promos)
                return now
              })
            })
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
    setExistingPromos([])
    setStatus('idle')
  }

  function handleCancel() {
    setInput('')
    setCandidate(null)
    setExistingPromos([])
    setStatus('idle')
  }

  return (
    <div className="flex flex-col gap-3">
      {onToggleAll && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(e) => onToggleAll(e.target.checked)}
            className="rounded"
          />
          Aplicar a todas las {plural}
        </label>
      )}

      {allSelected ? (
        <p className="text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
          La promoción aplica a <span className="font-medium">todas las {plural}</span>.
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
              <X size={12} /> No existe ningún {singular} con esa referencia
            </p>
          )}

          {status === 'resolved' && candidate && alreadySelected && (
            <p className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
              <Check size={12} /> Este {singular} ya está seleccionado
            </p>
          )}

          {status === 'resolved' && candidate && pricing && !alreadySelected && (
            <div className="border dark:border-gray-700 rounded-xl p-3 flex flex-col gap-3">
              <div className="flex items-center gap-3">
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
              </div>

              {existingPromos.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200 flex flex-col gap-1.5">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle size={13} className="shrink-0" />
                    {nounDemostrative} ya {existingPromos.length === 1 ? 'tiene una promoción vigente:' : 'tiene promociones vigentes:'}
                  </p>
                  <ul className="list-disc pl-5 flex flex-col gap-0.5">
                    {existingPromos.map((p) => (
                      <li key={p.id}>
                        {p.name ? <span className="font-medium">{p.name}</span> : null}
                        {p.name ? ' — ' : null}
                        {formatDiscountLabel({ discount_type: p.discountType, discount_value: p.discountValue })}
                      </li>
                    ))}
                  </ul>
                  <p>
                    Nueva promoción: <span className="font-medium">{newPromotionLabel}</span>
                  </p>
                  {newIsPriceDiscount
                    ? effectiveLabel && (
                        <p>
                          Los descuentos no se acumulan: se aplicará solo el mayor{' '}
                          <span className="font-semibold">→ {effectiveLabel}</span>
                        </p>
                      )
                    : (
                        <p>Esta promoción solo añade envío gratis; el descuento de precio vigente no cambia.</p>
                      )}
                </div>
              )}

              <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-gray-500 dark:text-gray-400">Precio anterior</dt>
                <dd className="text-right">{formatCOP(pricing.originalPrice)}</dd>
                <dt className="text-gray-500 dark:text-gray-400">Precio nuevo</dt>
                <dd className="text-right font-medium">{formatCOP(pricing.finalPrice)}</dd>
                <dt className="text-gray-500 dark:text-gray-400">Descuento</dt>
                <dd className="text-right text-red-600 dark:text-red-400">
                  {formatCOP(pricing.originalPrice - pricing.finalPrice)}
                  {pricing.discountType === 'percentage' && pricing.discountValue != null && (
                    <span className="text-gray-400 dark:text-gray-500"> ({pricing.discountValue}%)</span>
                  )}
                </dd>
                {pricing.freeShipping && (
                  <>
                    <dt className="text-gray-500 dark:text-gray-400">Envío</dt>
                    <dd className="text-right text-red-600 dark:text-red-400">Gratis</dd>
                  </>
                )}
              </dl>

              <div className="flex gap-2 justify-end">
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
