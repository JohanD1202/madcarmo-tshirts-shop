'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Play, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { createReturnAction, type CreateReturnPayloadItem } from '@/lib/actions/return_actions'
import { formatMoney } from '@/lib/utils/format_money'
import {
  RETURN_EVIDENCE_ACCEPT_ATTR,
  RETURN_EVIDENCE_IMAGE_MAX_BYTES,
  RETURN_EVIDENCE_MAX_FILES,
  RETURN_EVIDENCE_VIDEO_MAX_BYTES,
  RETURN_REASON_OPTIONS,
  isReturnEvidenceVideo,
  returnEvidenceMimeFromExt,
} from '@/lib/returns/return_constants'
import { returnableQuantity } from '@/lib/returns/return_eligibility'
import {
  RETRACTO_WINDOW_BUSINESS_DAYS,
  WARRANTY_WINDOW_CALENDAR_DAYS,
  RETURN_CLAIM_TYPE_LABELS,
  RETURN_CLAIM_TYPE_WINDOW_LABELS,
  claimTypeForReason,
  isReasonWithinWindow,
  reasonWindowDeadline,
} from '@/lib/returns/return_policy'
import { formatBogotaDate } from '@/lib/utils/bogota_time'
import { returnsRecipientLines } from '@/lib/config/business'
import { getDepartments, getMunicipalitiesByDepartment } from '@/lib/data/colombia_locations'
import type { ReturnableOrderItem, ReturnReason } from '@/types/database'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboComposition from '@/components/ui/ComboComposition'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'
import ImageLightbox from '@/components/ui/ImageLightbox'

// Media (foto/video) que se puede abrir en el visor ampliado compartido
// (ImageLightbox). `type` decide si el visor la muestra como <img> o como
// <video> reproducible.
type EvidencePreview = { src: string; type: 'image' | 'video' }

const EVIDENCE_BUCKET = 'return-evidence'
const DEPARTMENTS = getDepartments()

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
  // Instante exacto en que el pedido pasó a "Entregado" — punto de partida de
  // AMBAS ventanas (retracto 5 días hábiles / garantía 90 días calendario).
  deliveredAt: string | null
  defaultPickup: { address: string; city: string; department: string } | null
}

const inputClass =
  'w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100'
const selectClass =
  'w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed dark:disabled:bg-gray-800 dark:disabled:text-gray-500'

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

// Miniatura de un adjunto (foto o video) ya subido — reutilizada en el Paso
// 3 y en el resumen del Paso 4. Al hacer clic se abre el visor ampliado
// compartido (ImageLightbox), que para un video lo reproduce con controles.
// El video se muestra como miniatura muda con un icono de play encima (no
// con `controls` en línea) para que el clic siempre lleve al visor ampliado.
function EvidenceThumb({
  path,
  preview,
  onOpen,
  onRemove,
}: {
  path: string
  preview: string
  onOpen?: () => void
  onRemove?: () => void
}) {
  const isVideo = isReturnEvidenceVideo(path)
  const canOpen = !!onOpen && !!preview
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        onClick={onOpen}
        disabled={!canOpen}
        aria-label={isVideo ? 'Ampliar y reproducir el video' : 'Ampliar la imagen'}
        className={`block w-20 h-20 rounded-lg border overflow-hidden dark:border-gray-800 ${
          canOpen ? 'cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-black' : 'cursor-default'
        }`}
      >
        {preview ? (
          isVideo ? (
            <span className="relative block w-full h-full bg-black">
              <video src={preview} preload="metadata" muted playsInline className="w-full h-full object-cover" />
              <span className="absolute inset-0 flex items-center justify-center">
                <Play size={20} className="text-white drop-shadow" />
              </span>
            </span>
          ) : (
            <Image
              src={preview}
              alt="Adjunto"
              width={80}
              height={80}
              className="w-full h-full object-cover"
              unoptimized
            />
          )
        ) : (
          <span className="w-full h-full flex items-center justify-center text-[10px] text-gray-400">
            {isVideo ? 'Video' : 'OK'}
          </span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute -top-2 -right-2 bg-black text-white rounded-full p-0.5 dark:bg-white dark:text-black"
          aria-label="Quitar adjunto"
        >
          <X size={12} />
        </button>
      )}
    </span>
  )
}

// Motivos agrupados por régimen — mismo catálogo y mismas etiquetas que
// RETURN_REASON_OPTIONS, solo repartidos en dos <optgroup> para que el
// cliente vea de una que hay dos casos distintos y qué motivo cae en cada uno.
const RETRACTO_REASON_OPTIONS = RETURN_REASON_OPTIONS.filter(
  (o) => claimTypeForReason(o.value) === 'retracto'
)
const GARANTIA_REASON_OPTIONS = RETURN_REASON_OPTIONS.filter(
  (o) => claimTypeForReason(o.value) === 'garantia'
)

// Explica, para el motivo ya elegido en una línea, qué régimen aplica
// (retracto o garantía), su plazo y si la solicitud sigue dentro de ese
// plazo. Es la pieza que le muestra al cliente, de forma explícita, la
// diferencia entre los dos casos y la ventana que le corresponde.
function ReasonRegimeNotice({
  reason,
  deliveredAt,
}: {
  reason: ReturnReason
  deliveredAt: string | null
}) {
  const claimType = claimTypeForReason(reason)
  const withinWindow = isReasonWithinWindow(reason, deliveredAt)
  const deadlineISO = reasonWindowDeadline(reason, deliveredAt)
  const deadline = deadlineISO ? formatBogotaDate(deadlineISO) : null

  const tone = !withinWindow
    ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300'
    : claimType === 'garantia'
      ? 'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200'
      : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'

  return (
    <div className={`mt-2 rounded-lg border px-3 py-2 text-xs ${tone}`}>
      <p className="font-semibold">
        Régimen: {RETURN_CLAIM_TYPE_LABELS[claimType]} · Plazo: {RETURN_CLAIM_TYPE_WINDOW_LABELS[claimType]}
      </p>
      {withinWindow ? (
        <p className="mt-0.5">
          Tu solicitud está dentro del plazo{deadline ? ` (tienes hasta el ${deadline})` : ''}.
        </p>
      ) : (
        <p className="mt-0.5">
          {claimType === 'retracto'
            ? `El plazo de retracto (${RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega) ya venció. Si el producto tiene un defecto de fábrica, llegó averiado, es el equivocado o no cumple lo descrito, elige uno de esos motivos: están cubiertos por la garantía durante ${WARRANTY_WINDOW_CALENDAR_DAYS} días calendario desde la entrega.`
            : `El plazo de garantía (${WARRANTY_WINDOW_CALENDAR_DAYS} días calendario desde la entrega) ya venció.`}
        </p>
      )}
    </div>
  )
}

export default function ReturnRequestWizard({
  orderId,
  orderReference,
  userId,
  items,
  deliveredAt,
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
  // Media abierta en el visor ampliado (foto del producto o evidencia). null
  // = visor cerrado.
  const [lightbox, setLightbox] = useState<EvidencePreview | null>(null)

  // Abre una evidencia en el visor ampliado, decidiendo foto/video por la
  // extensión de su ruta en el bucket (misma lógica que la miniatura).
  function openEvidence(path: string, url: string) {
    if (!url) return
    setLightbox({ src: url, type: isReturnEvidenceVideo(path) ? 'video' : 'image' })
  }

  const selectedIds = Object.entries(sel)
    .filter(([, s]) => s.selected)
    .map(([id]) => id)

  const totalEvidence = selectedIds.reduce((n, id) => n + sel[id].evidencePaths.length, 0)
  const evidenceRoom = RETURN_EVIDENCE_MAX_FILES - totalEvidence

  function patch(id: string, next: Partial<SelectionState>) {
    setSel((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }))
  }

  function fileTooBig(file: File): boolean {
    const isVideo = file.type.startsWith('video/') || isReturnEvidenceVideo(file.name)
    const max = isVideo ? RETURN_EVIDENCE_VIDEO_MAX_BYTES : RETURN_EVIDENCE_IMAGE_MAX_BYTES
    return file.size > max
  }

  async function handleUpload(id: string, files: FileList | null) {
    if (!files || files.length === 0) return

    // Límite GLOBAL de 5 archivos (cualquier combinación de fotos y videos)
    // — se cuenta contra el total ya subido en todas las líneas.
    const room = RETURN_EVIDENCE_MAX_FILES - totalEvidence
    if (room <= 0) {
      patch(id, { uploadError: `Ya alcanzaste el máximo de ${RETURN_EVIDENCE_MAX_FILES} archivos en total.` })
      return
    }

    const picked = Array.from(files)
    let notice: string | null = null
    let toUpload = picked
    if (picked.length > room) {
      toUpload = picked.slice(0, room)
      notice = `Solo puedes adjuntar ${room} archivo${room === 1 ? '' : 's'} más (máximo ${RETURN_EVIDENCE_MAX_FILES} en total).`
    }

    const oversized = toUpload.filter(fileTooBig)
    if (oversized.length > 0) {
      toUpload = toUpload.filter((f) => !fileTooBig(f))
      notice = 'Algunos archivos superan el tamaño permitido (10 MB para fotos, 50 MB para videos) y no se adjuntaron.'
    }
    if (toUpload.length === 0) {
      patch(id, { uploadError: notice ?? 'No se pudo adjuntar el archivo.' })
      return
    }

    patch(id, { uploading: true, uploadError: notice })
    try {
      for (const file of toUpload) {
        const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase()
        const path = `${userId}/${crypto.randomUUID()}.${ext}`
        const { error: upErr } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, {
          contentType: file.type || returnEvidenceMimeFromExt(ext),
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
      patch(id, { uploadError: 'No se pudo subir el archivo. Intenta de nuevo.' })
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

  // Un motivo de retracto (talla/color/retracto/otro) exige estar dentro de
  // los 5 días hábiles desde la entrega; uno de garantía, dentro de los 90
  // días calendario. Espejo de la validación de create_return.
  function reasonOutOfWindow(reason: ReturnReason | ''): boolean {
    return reason !== '' && !isReasonWithinWindow(reason, deliveredAt)
  }

  // --- Validación por paso ---
  const step1Valid = selectedIds.length > 0
  const step2Valid = selectedIds.every(
    (id) =>
      sel[id].reason !== '' &&
      sel[id].reasonDetail.trim() !== '' &&
      !reasonOutOfWindow(sel[id].reason)
  )
  const step3Valid = totalEvidence >= 1 && !selectedIds.some((id) => sel[id].uploading)
  const pickupMunicipalities = getMunicipalitiesByDepartment(pickup.department)
  const step4Valid =
    pickup.address.trim() !== '' &&
    pickup.department.trim() !== '' &&
    pickupMunicipalities.includes(pickup.city) &&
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
        reasonDetail: s.reasonDetail.trim(),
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
          Te contactaremos para coordinar la recogida.
        </p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-800 px-4 py-2">
          <span className="font-mono font-semibold text-black dark:text-gray-100">{done.number}</span>
          <CopyReferenceButton reference={done.number} entityLabel="Número de devolución" />
        </div>
        {done.emailWarning && (
          <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">{done.emailWarning}</p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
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
                    <span className="font-bold text-gray-900 dark:text-gray-100">
                      {formatMoney(it.unit_price)}
                    </span>{' '}
                    c/u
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

      {/* Paso 2 — motivo + "Cuéntanos más" (obligatorio) */}
      {step === 2 && (
        <div className="flex flex-col gap-5">
          {/* Los dos casos de devolución, explicados antes de elegir motivo.
              El motivo que elijas determina automáticamente cuál aplica. */}
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-gray-900/40">
            <p className="font-semibold">Hay dos casos de devolución. El motivo que elijas define cuál aplica:</p>
            <ul className="mt-2 flex flex-col gap-2">
              <li className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-900 dark:bg-emerald-950/30">
                <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                  1. Retracto / devolución comercial
                </span>
                <span className="block text-emerald-800 dark:text-emerald-300">
                  Plazo: {RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde que el pedido se entregó.
                  Para cambio de talla, cambio de color, derecho de retracto (ya no lo quieres) u otro
                  motivo comercial.
                </span>
              </li>
              <li className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 dark:border-blue-900 dark:bg-blue-950/30">
                <span className="font-semibold text-blue-900 dark:text-blue-200">2. Garantía</span>
                <span className="block text-blue-800 dark:text-blue-300">
                  Plazo: {WARRANTY_WINDOW_CALENDAR_DAYS} días calendario desde que el pedido se entregó.
                  Solo para defecto de fábrica, producto averiado/dañado, producto
                  equivocado y producto que no cumple lo descrito en la página. Estos motivos pueden
                  solicitarse durante los {WARRANTY_WINDOW_CALENDAR_DAYS} días aunque ya hayan pasado los{' '}
                  {RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles del retracto.
                </span>
              </li>
            </ul>
          </div>
          {selectedIds.map((id) => {
            const meta = eligibleItems.find((it) => it.order_item_id === id)!
            const s = sel[id]
            const detailMissing = s.reasonDetail.trim() === ''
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
                  <optgroup label={`Retracto / devolución comercial — ${RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles`}>
                    {RETRACTO_REASON_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={`Garantía — ${WARRANTY_WINDOW_CALENDAR_DAYS} días calendario`}>
                    {GARANTIA_REASON_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {s.reason !== '' && <ReasonRegimeNotice reason={s.reason} deliveredAt={deliveredAt} />}

                <label className="block text-sm font-medium mt-3 mb-1">
                  Cuéntanos más sobre el motivo de tu devolución{' '}
                  <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                  Describe tu caso de la manera más detallada y explícita posible para que podamos
                  revisarlo adecuadamente.
                </p>
                <textarea
                  value={s.reasonDetail}
                  onChange={(e) => patch(id, { reasonDetail: e.target.value })}
                  rows={3}
                  placeholder="Ej: la costura del lado izquierdo viene descosida y el estampado tiene una mancha…"
                  className={inputClass}
                />
                {detailMissing && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    Este campo es obligatorio. Explica con detalle lo ocurrido.
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Paso 3 — evidencias (fotos + videos) */}
      {step === 3 && (
        <div className="flex flex-col gap-5">
          <div className="text-sm text-gray-600 dark:text-gray-400 flex flex-col gap-1.5">
            <p className="text-black dark:text-gray-100 font-medium">Adjunta las evidencias de tu caso.</p>
            <p>
              Puedes subir fotografías o videos del producto. Si lo consideras necesario, puedes
              grabar un video mostrando el producto y explicando con mayor detalle lo ocurrido. Esto
              nos ayudará a comprender mejor tu caso durante la revisión.
            </p>
            <p>
              Adjunta al menos <strong>1 archivo</strong> y hasta un{' '}
              <strong>máximo de {RETURN_EVIDENCE_MAX_FILES}</strong> en total (cualquier combinación
              de fotos y videos).
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-500">
              {totalEvidence} de {RETURN_EVIDENCE_MAX_FILES} archivos adjuntados.
            </p>
          </div>
          {selectedIds.map((id) => {
            const meta = eligibleItems.find((it) => it.order_item_id === id)!
            const s = sel[id]
            return (
              <div key={id} className="border rounded-xl p-4 dark:border-gray-800">
                <p className="text-sm font-medium">{meta.product_name}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {s.evidencePreviews.map((src, i) => (
                    <EvidenceThumb
                      key={s.evidencePaths[i]}
                      path={s.evidencePaths[i]}
                      preview={src}
                      onOpen={() => openEvidence(s.evidencePaths[i], src)}
                      onRemove={() => removeEvidence(id, i)}
                    />
                  ))}
                  {evidenceRoom > 0 && (
                    <label className="w-20 h-20 rounded-lg border border-dashed dark:border-gray-700 flex items-center justify-center cursor-pointer text-xs text-gray-400 hover:border-gray-400">
                      {s.uploading ? <Loader2 size={16} className="animate-spin" /> : '+'}
                      <input
                        type="file"
                        accept={RETURN_EVIDENCE_ACCEPT_ATTR}
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          handleUpload(id, e.target.files)
                          e.target.value = ''
                        }}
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
        <div className="flex flex-col gap-6">
          <div>
            <h3 className="text-sm font-semibold mb-3">Dirección de recogida</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                  Departamento <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <select
                  value={pickup.department}
                  onChange={(e) => setPickup({ ...pickup, department: e.target.value, city: '' })}
                  className={selectClass}
                >
                  <option value="" disabled>
                    Seleccione departamento
                  </option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  className={`block text-xs font-medium mb-1 ${
                    pickup.department ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400 dark:text-gray-600'
                  }`}
                >
                  Municipio <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <select
                  value={pickup.city}
                  onChange={(e) => setPickup({ ...pickup, city: e.target.value })}
                  disabled={!pickup.department}
                  className={selectClass}
                >
                  <option value="" disabled>
                    Seleccione municipio
                  </option>
                  {pickupMunicipalities.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={pickup.address}
                onChange={(e) => setPickup({ ...pickup, address: e.target.value })}
                placeholder="Dirección *"
                className={`${inputClass} sm:col-span-2`}
              />
              <input
                value={pickup.notes}
                onChange={(e) => setPickup({ ...pickup, notes: e.target.value })}
                placeholder="Indicaciones para la recogida (opcional)"
                className={`${inputClass} sm:col-span-2`}
              />
            </div>
          </div>

          {/* Rotulado del paquete: remitente (datos del cliente) + destinatario
              (config central RETURNS_RECIPIENT — mostrará "XXXX" hasta tener
              los datos reales de Madcarmo). Mismo dato que el tutorial y el PDF. */}
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/30">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Es muy importante que el paquete esté correctamente rotulado antes de entregarlo a la
              transportadora.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Remitente
                </p>
                <p className="mt-1 text-amber-900 dark:text-amber-100">
                  Tu nombre completo, número de cédula, teléfono y dirección.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Destinatario
                </p>
                <ul className="mt-1 space-y-0.5 text-amber-900 dark:text-amber-100">
                  {returnsRecipientLines().map((line) => (
                    <li key={line.label}>
                      <span className="text-amber-700 dark:text-amber-300">{line.label}: </span>
                      {line.value}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="mt-3 text-xs text-amber-800 dark:text-amber-300">
              ¿Dudas? Revisa el{' '}
              <Link
                href="/como-hacer-una-devolucion"
                target="_blank"
                className="underline hover:text-amber-900 dark:hover:text-amber-100"
              >
                tutorial «Cómo hacer las devoluciones»
              </Link>
              .
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-3">Revisa tu solicitud</h3>
            <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border border-gray-100 dark:border-gray-800 rounded-xl px-4">
              {selectedIds.map((id) => {
                const meta = eligibleItems.find((it) => it.order_item_id === id)!
                const s = sel[id]
                const reasonLabel =
                  RETURN_REASON_OPTIONS.find((r) => r.value === s.reason)?.label ?? ''
                return (
                  <div key={id} className="py-4 first:pt-4 last:pb-4">
                    <div className="flex items-start gap-4">
                      {meta.image_url ? (
                        <button
                          type="button"
                          onClick={() => setLightbox({ src: meta.image_url as string, type: 'image' })}
                          aria-label={`Ampliar la foto de ${meta.product_name}`}
                          className="shrink-0 rounded-lg overflow-hidden cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-black"
                        >
                          <Image
                            src={meta.image_url}
                            alt={meta.product_name}
                            width={56}
                            height={56}
                            className="w-14 h-14 object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{meta.product_name}</p>
                        {meta.product_reference && (
                          <TshirtReferenceBadge
                            reference={meta.product_reference}
                            size="sm"
                            className="mt-0.5"
                          />
                        )}
                        <div className="mt-1.5">
                          <VariantDisplay
                            color={meta.color || null}
                            size={meta.size || null}
                            displaySize="md"
                          />
                        </div>
                        {meta.product_type === 'combo' && meta.combo && (
                          <ComboComposition combo={meta.combo} className="mt-2" />
                        )}
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                          Cantidad: {s.quantity} ·{' '}
                          <span className="font-bold text-gray-900 dark:text-gray-100">
                            {formatMoney(meta.unit_price)}
                          </span>{' '}
                          c/u
                        </p>
                        <p className="text-sm mt-2">
                          <span className="text-gray-400 dark:text-gray-500">Motivo: </span>
                          {reasonLabel}
                        </p>
                        {s.reasonDetail.trim() && (
                          <p className="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-line">
                            {s.reasonDetail.trim()}
                          </p>
                        )}
                        {s.evidencePaths.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-3">
                            {s.evidencePreviews.map((src, i) => (
                              <EvidenceThumb
                                key={s.evidencePaths[i]}
                                path={s.evidencePaths[i]}
                                preview={src}
                                onOpen={() => openEvidence(s.evidencePaths[i], src)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="text-sm font-bold shrink-0">
                        {formatMoney(meta.unit_price * s.quantity)}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-2">Dirección de recogida</h3>
            <div className="rounded-xl border border-gray-100 dark:border-gray-800 p-4 text-sm text-gray-700 dark:text-gray-300">
              <p>{pickup.address || '—'}</p>
              <p className="text-gray-500 dark:text-gray-400">
                {[pickup.city, pickup.department].filter(Boolean).join(', ') || '—'}
              </p>
              {pickup.notes.trim() && (
                <p className="mt-1 text-gray-500 dark:text-gray-400">
                  Indicaciones: {pickup.notes.trim()}
                </p>
              )}
            </div>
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
. Entiendo que el derecho de retracto se ejerce dentro de{' '}
              {RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega y la garantía dentro de{' '}
              {WARRANTY_WINDOW_CALENDAR_DAYS} días, y que los productos deben devolverse sin uso y en
              su empaque original.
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

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          mediaType={lightbox.type}
          alt="Vista ampliada"
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  )
}
