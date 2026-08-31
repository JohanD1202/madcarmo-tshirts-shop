'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Check, Loader2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { createReturnAction, type CreateReturnPayloadItem } from '@/lib/actions/return_actions'
import { formatMoney } from '@/lib/utils/format_money'
import {
  RETURN_REASON_OPTIONS,
  RETURN_WINDOW_BUSINESS_DAYS,
  reasonRequiresEvidence,
} from '@/lib/returns/return_constants'
import { returnableQuantity } from '@/lib/returns/return_eligibility'
import type { ReturnableOrderItem, ReturnReason } from '@/types/database'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboComposition from '@/components/ui/ComboComposition'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

const EVIDENCE_BUCKET = 'return-evidence'
const MAX_EVIDENCE_PER_ITEM = 5

type SelectionState = {
  selected: boolean
  quantity: number
  reason: ReturnReason | ''
  reasonDetail: string
  evidencePaths: string[]
  evidencePreviews: string[]
  uploading: boolean
  uploadError: string | null
}

type Props = {
  orderId: string
  orderReference: string | null
  userId: string
  items: ReturnableOrderItem[]
  defaultPickup: { address: string; city: string; department: string } | null
}

const inputClass =
  'w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100'

// Encabezado de progreso — mismo lenguaje visual que el Checkout
// (CheckoutStepsHeader): círculos grandes numerados, check al completar,
// líneas conectoras. Solo presentación; la navegación sigue por los
// botones Atrás / Continuar.
function StepsHeader({ current, steps }: { current: number; steps: string[] }) {
  return (
    <ol className="flex items-center gap-2 sm:gap-3 mb-10 overflow-x-auto pb-1 -mx-6 px-6 sm:mx-0 sm:px-0">
      {steps.map((label, i) => {
        const n = i + 1
        const isActive = current === n
        const isDone = current > n
        return (
          <li key={label} className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3">
              <span
                className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold transition ${
                  isActive
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : isDone
                      ? 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                      : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500'
                }`}
              >
                {isDone ? <Check size={16} /> : n}
              </span>
              <span
                className={`text-sm font-medium whitespace-nowrap transition ${
                  isActive
                    ? 'text-black dark:text-gray-100'
                    : isDone
                      ? 'text-gray-500 dark:text-gray-400'
                      : 'text-gray-400 dark:text-gray-500'
                }`}
              >
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <span className="w-5 sm:w-10 h-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export default function ReturnRequestWizard({
  orderId,
  orderReference,
  userId,
  items,
  defaultPickup,
}: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  // Solo líneas elegibles: no Bajo Pedido y con unidades por devolver.
  const eligibleItems = useMemo(
    () => items.filter((it) => !it.made_to_order && returnableQuantity(it.quantity, it.already_returned) > 0),
    [items]
  )
  const hasMadeToOrder = items.some((it) => it.made_to_order)

  const [step, setStep] = useState(1)
  const [sel, setSel] = useState<Record<string, SelectionState>>(() =>
    Object.fromEntries(
      eligibleItems.map((it) => [
        it.order_item_id,
        {
          selected: false,
          quantity: 1,
          reason: '',
          reasonDetail: '',
          evidencePaths: [],
          evidencePreviews: [],
          uploading: false,
          uploadError: null,
        } as SelectionState,
      ])
    )
  )
  const [pickup, setPickup] = useState({
    address: defaultPickup?.address ?? '',
    city: defaultPickup?.city ?? '',
    department: defaultPickup?.department ?? '',
    notes: '',
  })
  const [accepted, setAccepted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ number: string; emailWarning?: string } | null>(null)

  const selectedIds = Object.entries(sel)
    .filter(([, s]) => s.selected)
    .map(([id]) => id)

  function patch(id: string, next: Partial<SelectionState>) {
    setSel((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }))
  }

  async function handleUpload(id: string, files: FileList | null) {
    if (!files || files.length === 0) return
    const state = sel[id]
    const room = MAX_EVIDENCE_PER_ITEM - state.evidencePaths.length
    const toUpload = Array.from(files).slice(0, Math.max(0, room))
    if (toUpload.length === 0) return

    patch(id, { uploading: true, uploadError: null })
    try {
      for (const file of toUpload) {
        const ext = file.name.split('.').pop() ?? 'jpg'
        const path = `${userId}/${crypto.randomUUID()}.${ext}`
        const { error: upErr } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, {
          contentType: file.type || 'image/jpeg',
          upsert: false,
        })
        if (upErr) throw upErr
        const { data: signed } = await supabase.storage
          .from(EVIDENCE_BUCKET)
          .createSignedUrl(path, 3600)
        setSel((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            evidencePaths: [...prev[id].evidencePaths, path],
            evidencePreviews: [...prev[id].evidencePreviews, signed?.signedUrl ?? ''],
          },
        }))
      }
    } catch {
      patch(id, { uploadError: 'No se pudo subir la imagen. Intenta de nuevo.' })
    } finally {
      patch(id, { uploading: false })
    }
  }

  function removeEvidence(id: string, index: number) {
    const state = sel[id]
    const path = state.evidencePaths[index]
    void supabase.storage.from(EVIDENCE_BUCKET).remove([path])
    patch(id, {
      evidencePaths: state.evidencePaths.filter((_, i) => i !== index),
      evidencePreviews: state.evidencePreviews.filter((_, i) => i !== index),
    })
  }

  // --- Validación por paso ---
  const step1Valid = selectedIds.length > 0
  const step2Valid = selectedIds.every((id) => sel[id].reason !== '')
  const step3Valid = selectedIds.every(
    (id) => !reasonRequiresEvidence(sel[id].reason as ReturnReason) || sel[id].evidencePaths.length > 0
  )
  const step4Valid =
    pickup.address.trim() !== '' &&
    pickup.city.trim() !== '' &&
    pickup.department.trim() !== '' &&
    accepted &&
    !selectedIds.some((id) => sel[id].uploading)

  async function submit() {
    if (!step4Valid || submitting) return
    setSubmitting(true)
    setError(null)

    const payloadItems: CreateReturnPayloadItem[] = selectedIds.map((id) => {
      const s = sel[id]
      const meta = eligibleItems.find((it) => it.order_item_id === id)!
      return {
        orderItemId: id,
        productName: meta.product_name,
        quantity: s.quantity,
        reason: s.reason as ReturnReason,
        reasonDetail: s.reasonDetail,
        evidencePaths: s.evidencePaths,
      }
    })

    const result = await createReturnAction({
      orderId,
      orderReference,
      pickupAddress: pickup.address,
      pickupCity: pickup.city,
      pickupDepartment: pickup.department,
      pickupNotes: pickup.notes,
      items: payloadItems,
    })

    if (!result.ok) {
      setError(result.error)
      setSubmitting(false)
      return
    }
    setDone({ number: result.number, emailWarning: result.emailWarning })
    router.refresh()
  }

  if (done) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-8 text-center">
        <h2 className="text-lg font-semibold">Solicitud de devolución registrada</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Tu número de devolución es <strong>{done.number}</strong>. Te contactaremos para coordinar
          la recogida.
        </p>
        {done.emailWarning && (
          <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">{done.emailWarning}</p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <span className="inline-flex items-center rounded-full border border-gray-300 px-4 py-2 text-sm dark:border-gray-700">
            <CopyReferenceButton reference={done.number} entityLabel="Número de devolución" variant="label" />
          </span>
          <Link
            href="/mi-cuenta/devoluciones"
            className="rounded-full bg-black px-5 py-2 text-sm font-medium text-white dark:bg-white dark:text-black"
          >
            Ver mis devoluciones
          </Link>
        </div>
      </div>
    )
  }

  if (eligibleItems.length === 0) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-8">
        <p className="text-sm text-gray-600 dark:text-gray-400">
          No hay productos de este pedido que puedan devolverse
          {hasMadeToOrder ? ' (los productos Bajo Pedido no admiten devolución)' : ''}, o ya
          solicitaste su devolución.
        </p>
        <Link
          href="/mi-cuenta/pedidos"
          className="mt-4 inline-block text-sm underline hover:text-black dark:hover:text-gray-100"
        >
          Volver a mis pedidos
        </Link>
      </div>
    )
  }

  const steps = ['Productos', 'Motivo', 'Evidencias', 'Recogida y envío']

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <StepsHeader current={step} steps={steps} />

      {/* Paso 1 — productos */}
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Selecciona los productos que quieres devolver y la cantidad.
          </p>
          {hasMadeToOrder && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Los productos <strong>Bajo Pedido</strong> no admiten devolución y no aparecen en esta
              lista.
            </p>
          )}
          {eligibleItems.map((it) => {
            const s = sel[it.order_item_id]
            const max = returnableQuantity(it.quantity, it.already_returned)
            return (
              <label
                key={it.order_item_id}
                className={`flex items-start gap-3 border rounded-xl p-4 cursor-pointer transition ${
                  s.selected ? 'border-black dark:border-gray-100' : 'border-gray-200 dark:border-gray-800'
                }`}
              >
                <input
                  type="checkbox"
                  checked={s.selected}
                  onChange={(e) => patch(it.order_item_id, { selected: e.target.checked })}
                  className="mt-1 accent-black"
                />
                {it.image_url ? (
                  <Image
                    src={it.image_url}
                    alt={it.product_name}
                    width={56}
                    height={56}
                    className="w-14 h-14 object-cover rounded-lg shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{it.product_name}</p>
                  {it.product_reference && (
                    <TshirtReferenceBadge
                      reference={it.product_reference}
                      size="sm"
                      className="mt-0.5"
                    />
                  )}
                  <div className="mt-1.5">
                    <VariantDisplay color={it.color || null} size={it.size || null} displaySize="md" />
                  </div>
                  {it.product_type === 'combo' && it.combo && (
                    <ComboComposition combo={it.combo} className="mt-2" />
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                    {formatMoney(it.unit_price)} c/u
                  </p>
                  {s.selected && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-xs text-gray-500 dark:text-gray-400">Cantidad:</span>
                      <select
                        value={s.quantity}
                        onChange={(e) =>
                          patch(it.order_item_id, { quantity: Number(e.target.value) })
                        }
                        className="border rounded-lg px-2 py-1 text-sm dark:border-gray-700 dark:bg-gray-900"
                      >
                        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-gray-400 dark:text-gray-500">de {max}</span>
                    </div>
                  )}
                </div>
              </label>
            )
          })}
        </div>
      )}

      {/* Paso 2 — motivo */}
      {step === 2 && (
        <div className="flex flex-col gap-5">
          {selectedIds.map((id) => {
            const meta = eligibleItems.find((it) => it.order_item_id === id)!
            const s = sel[id]
            return (
              <div key={id} className="border rounded-xl p-4 dark:border-gray-800">
                <p className="text-sm font-medium mb-1">
                  {meta.product_name}{' '}
                  <span className="text-gray-400 dark:text-gray-500">× {s.quantity}</span>
                </p>
                {meta.product_reference && (
                  <TshirtReferenceBadge reference={meta.product_reference} size="sm" className="mb-2" />
                )}
                <select
                  value={s.reason}
                  onChange={(e) => patch(id, { reason: e.target.value as ReturnReason })}
                  className={inputClass}
                >
                  <option value="">Selecciona un motivo…</option>
                  {RETURN_REASON_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <textarea
                  value={s.reasonDetail}
                  onChange={(e) => patch(id, { reasonDetail: e.target.value })}
                  rows={2}
                  placeholder="Cuéntanos más (opcional)"
                  className={`${inputClass} mt-2`}
                />
              </div>
            )
          })}
        </div>
      )}

      {/* Paso 3 — evidencias */}
      {step === 3 && (
        <div className="flex flex-col gap-5">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Adjunta fotos del producto. Es obligatorio para motivos como producto averiado,
            equivocado o con defecto de fábrica.
          </p>
          {selectedIds.map((id) => {
            const meta = eligibleItems.find((it) => it.order_item_id === id)!
            const s = sel[id]
            const required = reasonRequiresEvidence(s.reason as ReturnReason)
            return (
              <div key={id} className="border rounded-xl p-4 dark:border-gray-800">
                <p className="text-sm font-medium">
                  {meta.product_name}{' '}
                  {required && <span className="text-red-600 dark:text-red-400">*</span>}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {s.evidencePreviews.map((src, i) => (
                    <span key={s.evidencePaths[i]} className="relative">
                      {src ? (
                        <Image
                          src={src}
                          alt="Evidencia"
                          width={64}
                          height={64}
                          className="w-16 h-16 object-cover rounded-lg border dark:border-gray-800"
                          unoptimized
                        />
                      ) : (
                        <span className="w-16 h-16 rounded-lg border dark:border-gray-800 flex items-center justify-center text-[10px] text-gray-400">
                          OK
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeEvidence(id, i)}
                        className="absolute -top-2 -right-2 bg-black text-white rounded-full p-0.5 dark:bg-white dark:text-black"
                        aria-label="Quitar imagen"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                  {s.evidencePaths.length < MAX_EVIDENCE_PER_ITEM && (
                    <label className="w-16 h-16 rounded-lg border border-dashed dark:border-gray-700 flex items-center justify-center cursor-pointer text-xs text-gray-400 hover:border-gray-400">
                      {s.uploading ? <Loader2 size={16} className="animate-spin" /> : '+'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => handleUpload(id, e.target.files)}
                      />
                    </label>
                  )}
                </div>
                {s.uploadError && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">{s.uploadError}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Paso 4 — recogida + resumen */}
      {step === 4 && (
        <div className="flex flex-col gap-5">
          <div>
            <h3 className="text-sm font-semibold mb-3">Dirección de recogida</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={pickup.address}
                onChange={(e) => setPickup({ ...pickup, address: e.target.value })}
                placeholder="Dirección *"
                className={inputClass}
              />
              <input
                value={pickup.city}
                onChange={(e) => setPickup({ ...pickup, city: e.target.value })}
                placeholder="Municipio *"
                className={inputClass}
              />
              <input
                value={pickup.department}
                onChange={(e) => setPickup({ ...pickup, department: e.target.value })}
                placeholder="Departamento *"
                className={inputClass}
              />
              <input
                value={pickup.notes}
                onChange={(e) => setPickup({ ...pickup, notes: e.target.value })}
                placeholder="Indicaciones para la recogida (opcional)"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-3">Resumen</h3>
            <ul className="text-sm text-gray-700 dark:text-gray-300 flex flex-col gap-1">
              {selectedIds.map((id) => {
                const meta = eligibleItems.find((it) => it.order_item_id === id)!
                const s = sel[id]
                const reasonLabel =
                  RETURN_REASON_OPTIONS.find((r) => r.value === s.reason)?.label ?? ''
                return (
                  <li key={id}>
                    {meta.product_name}
                    {meta.product_reference ? ` (${meta.product_reference})` : ''} × {s.quantity} —{' '}
                    {reasonLabel}
                  </li>
                )
              })}
            </ul>
          </div>

          <label className="flex items-start gap-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5 accent-black"
            />
            <span>
              He leído y acepto la{' '}
              <Link
                href="/entregas-y-devoluciones"
                target="_blank"
                className="underline hover:text-black dark:hover:text-gray-100"
              >
                Política de Entregas y Devoluciones
              </Link>
              . Entiendo que la solicitud debe hacerse dentro de {RETURN_WINDOW_BUSINESS_DAYS} días
              hábiles desde la entrega y que los productos deben devolverse sin uso y en su empaque
              original.
            </span>
          </label>

          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>
      )}

      {/* Navegación */}
      <div className="flex items-center justify-between mt-8 pt-6 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          disabled={step === 1}
          className="text-sm text-gray-500 hover:text-black disabled:opacity-30 dark:text-gray-400 dark:hover:text-gray-100"
        >
          Atrás
        </button>

        {step < 4 ? (
          <button
            type="button"
            onClick={() => setStep((s) => s + 1)}
            disabled={
              (step === 1 && !step1Valid) ||
              (step === 2 && !step2Valid) ||
              (step === 3 && !step3Valid)
            }
            className="rounded-full bg-black px-6 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40 dark:bg-white dark:text-black"
          >
            Continuar
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!step4Valid || submitting}
            className="inline-flex items-center gap-2 rounded-full bg-black px-6 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            Enviar solicitud
          </button>
        )}
      </div>
    </div>
  )
}
