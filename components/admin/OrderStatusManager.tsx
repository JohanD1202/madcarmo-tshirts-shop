'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updateOrderStatusAction } from '@/lib/actions/admin_orders_actions'
import { useToast } from '@/contexts/ToastContext'
import { ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from '@/lib/constants/order_status'
import { validateOrderStatusChangeFields } from '@/lib/orders/order_status_rules'
import { compressPackedPhoto } from '@/lib/email/compress_packed_photo'
import { PACKED_PHOTO_ACCEPT_ATTR } from '@/lib/email/packed_photo_constraints'
import { AppError } from '@/lib/errors/app_error'
import type { OrderStatus } from '@/types/database'
import { OrderStatusBadge } from './OrderStatusBadges'
import ConfirmDialog from './ConfirmDialog'

type OrderStatusManagerProps = {
  orderId: string
  reference: string
  status: OrderStatus
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm text-black dark:text-gray-100">{value}</p>
    </div>
  )
}

const FIELD_LABEL_CLASS = 'block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1'
const FIELD_INPUT_CLASS =
  'w-full border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100'

// Badge + select + diálogo de confirmación, todo en un mismo componente:
// así el badge (visible acá y en la ficha del pedido, ver page.tsx) y el
// select comparten una única fuente de verdad (`value`) y se actualizan
// juntos en el momento exacto en que el servidor responde, sin depender de
// que dos componentes separados terminen de sincronizarse por su cuenta.
//
// El select solo ofrece transiciones alcanzables desde el estado actual
// (ORDER_STATUS_TRANSITIONS, misma fuente que valida el servidor en
// updateOrderStatus) — nunca "cualquier estado a cualquier estado". Cuando
// el destino es 'packed' o 'shipped', el diálogo de confirmación agrega los
// campos que ese estado requiere (ver requisitos 5 y 7) antes de dejar
// confirmar.
export default function OrderStatusManager({ orderId, reference, status }: OrderStatusManagerProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState(status)
  // Selección todavía no confirmada por el usuario — mientras no sea null,
  // el ConfirmDialog está abierto y NADA se ha enviado al servidor.
  const [pendingStatus, setPendingStatus] = useState<OrderStatus | null>(null)
  const [trackingNumber, setTrackingNumber] = useState('')
  const [carrierInfo, setCarrierInfo] = useState('')
  // Ya comprimida (ver compress_packed_photo.ts) — nunca el archivo
  // original tal cual salió de la cámara/galería. null tanto si no se
  // seleccionó nada como si la compresión falló (ver handlePhotoChange).
  const [packedPhoto, setPackedPhoto] = useState<File | null>(null)
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [isPending, startTransition] = useTransition()

  const availableTransitions = ORDER_STATUS_TRANSITIONS[value]

  function requestChange(next: OrderStatus) {
    if (next === value || isPending) return
    setTrackingNumber('')
    setCarrierInfo('')
    setPackedPhoto(null)
    if (photoInputRef.current) photoInputRef.current.value = ''
    setPendingStatus(next)
  }

  function cancelChange() {
    setPendingStatus(null)
  }

  // Comprime en el navegador ANTES de guardar el archivo en estado (ver
  // requisito "antes de enviar la imagen al servidor, comprimirla" — nunca
  // se guarda el original sin comprimir, ni siquiera momentáneamente). Si
  // falla (formato no permitido, o sigue pesando demasiado incluso tras
  // comprimir), se avisa y se limpia la selección — el envío del cambio de
  // estado queda bloqueado mientras tanto (ver disabled del botón Guardar).
  async function handlePhotoChange(file: File | null) {
    if (!file) {
      setPackedPhoto(null)
      return
    }

    setIsCompressingPhoto(true)
    try {
      const compressed = await compressPackedPhoto(file)
      setPackedPhoto(compressed)
    } catch (err) {
      setPackedPhoto(null)
      if (photoInputRef.current) photoInputRef.current.value = ''
      showToast(err instanceof AppError ? err.message : 'No se pudo procesar la foto', 'error')
    } finally {
      setIsCompressingPhoto(false)
    }
  }

  function confirmChange() {
    if (!pendingStatus || isCompressingPhoto) return
    const next = pendingStatus

    const fieldsError = validateOrderStatusChangeFields(next, { trackingNumber, carrierInfo })
    if (fieldsError) {
      showToast(fieldsError, 'error')
      return
    }

    setPendingStatus(null)

    startTransition(async () => {
      const formData = new FormData()
      if (next === 'shipped') {
        formData.set('trackingNumber', trackingNumber)
        formData.set('carrierInfo', carrierInfo)
      }
      if (next === 'packed' && packedPhoto) {
        formData.set('packedPhoto', packedPhoto)
      }

      const result = await updateOrderStatusAction(orderId, next, formData)

      if (result.error) {
        showToast(result.error, 'error')
        return
      }

      // El estado ya quedó guardado en el servidor tanto si hubo emailError
      // como si no (ver UpdateOrderStatusActionResult) — el badge/select
      // deben reflejarlo en cualquiera de los dos casos, nunca solo en el
      // camino feliz.
      setValue(next)
      if (result.emailError) {
        showToast(result.emailError, 'error')
      } else {
        showToast('Estado del pedido actualizado y correo enviado')
      }
      router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <OrderStatusBadge status={value} />

      {availableTransitions.length > 0 && (
        <select
          value={value}
          disabled={isPending}
          onChange={(e) => requestChange(e.target.value as OrderStatus)}
          aria-label="Estado del pedido"
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100 disabled:opacity-50"
        >
          <option value={value}>{ORDER_STATUS_LABELS[value]}</option>
          {availableTransitions.map((option) => (
            <option key={option} value={option}>
              {ORDER_STATUS_LABELS[option]}
            </option>
          ))}
        </select>
      )}

      {isPending && <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500" aria-label="Actualizando..." />}

      <ConfirmDialog
        open={pendingStatus !== null}
        title="¿Cambiar estado del pedido?"
        danger={pendingStatus === 'cancelled'}
        confirmLabel="Guardar cambios y enviar correo"
        cancelLabel="Cancelar"
        pending={isCompressingPhoto}
        onCancel={cancelChange}
        onConfirm={confirmChange}
        description={
          pendingStatus && (
            <>
              <ConfirmRow label="Pedido" value={reference} />
              <ConfirmRow label="Estado actual" value={ORDER_STATUS_LABELS[value]} />
              <ConfirmRow label="Nuevo estado" value={ORDER_STATUS_LABELS[pendingStatus]} />

              {pendingStatus === 'packed' && (
                <div className="mt-3">
                  <label className={FIELD_LABEL_CLASS} htmlFor="packed-photo">
                    Foto del pedido empacado (opcional)
                  </label>
                  <input
                    id="packed-photo"
                    ref={photoInputRef}
                    type="file"
                    accept={PACKED_PHOTO_ACCEPT_ATTR}
                    disabled={isCompressingPhoto}
                    onChange={(e) => handlePhotoChange(e.target.files?.[0] ?? null)}
                    className="text-sm w-full disabled:opacity-50"
                  />
                  {isCompressingPhoto ? (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 flex items-center gap-1.5">
                      <Loader2 size={12} className="animate-spin" />
                      Comprimiendo foto...
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                      {packedPhoto
                        ? `Lista (${Math.ceil(packedPhoto.size / 1024)} KB) — se adjunta al correo del cliente y no se guarda en ningún otro lugar.`
                        : 'Se comprime en tu navegador y se adjunta al correo del cliente — no se guarda en ningún otro lugar.'}
                    </p>
                  )}
                </div>
              )}

              {pendingStatus === 'shipped' && (
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <label className={FIELD_LABEL_CLASS} htmlFor="tracking-number">
                      Número de guía
                    </label>
                    <input
                      id="tracking-number"
                      type="text"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="123456789"
                      className={FIELD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={FIELD_LABEL_CLASS} htmlFor="carrier-info">
                      Transportadora / seguimiento
                    </label>
                    <textarea
                      id="carrier-info"
                      value={carrierInfo}
                      onChange={(e) => setCarrierInfo(e.target.value)}
                      placeholder={'Servientrega\nhttps://...'}
                      rows={3}
                      className={FIELD_INPUT_CLASS}
                    />
                  </div>
                </div>
              )}
            </>
          )
        }
      />
    </div>
  )
}
