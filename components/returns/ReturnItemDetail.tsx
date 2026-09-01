import Image from 'next/image'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_REASON_LABELS, isReturnEvidenceVideo } from '@/lib/returns/return_constants'
import type { ReturnDetailItem } from '@/types/database'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboComposition from '@/components/ui/ComboComposition'

// Una línea de "Productos" de una devolución — MISMO nivel de detalle y
// mismo lenguaje visual que components/admin/OrderItemRow.tsx (Admin →
// Pedidos / rastreo): imagen, nombre, referencia en negrilla
// (TshirtReferenceBadge), círculo de color + talla en negrilla
// (VariantDisplay) y, si es un Combo, el desglose real de sus componentes
// (ComboComposition). Encima de eso, lo propio de una devolución: motivo,
// detalle y evidencias (fotos y videos). Compartido por el detalle de Mi
// Cuenta y el del Panel Admin — nunca una segunda representación de la fila.
export default function ReturnItemDetail({ item }: { item: ReturnDetailItem }) {
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-4">
        {item.image_url ? (
          <Image
            src={item.image_url}
            alt={item.product_name || 'Producto'}
            width={56}
            height={56}
            className="w-14 h-14 object-cover rounded-lg shrink-0"
          />
        ) : (
          <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
        )}

        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{item.product_name || 'Producto eliminado'}</p>
          {item.product_reference && (
            <TshirtReferenceBadge reference={item.product_reference} className="mt-0.5" size="sm" />
          )}
          <div className="mt-1.5">
            <VariantDisplay color={item.color || null} size={item.size || null} displaySize="md" />
          </div>

          {item.product_type === 'combo' && item.combo && (
            <ComboComposition combo={item.combo} className="mt-2" />
          )}

          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
            Cantidad: {item.quantity} ·{' '}
            <span className="font-bold text-gray-900 dark:text-gray-100">
              {formatMoney(item.unit_price)}
            </span>{' '}
            c/u
          </p>

          <p className="text-sm mt-2">
            <span className="text-gray-400 dark:text-gray-500">Motivo: </span>
            {RETURN_REASON_LABELS[item.reason] ?? item.reason}
          </p>
          {item.reason_detail && (
            <p className="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-line">
              {item.reason_detail}
            </p>
          )}

          {item.evidence.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {item.evidence.map((ev) => {
                if (!ev.signed_url) {
                  return (
                    <span
                      key={ev.id}
                      className="text-xs text-gray-400 dark:text-gray-500 border dark:border-gray-800 rounded-lg px-2 py-1"
                    >
                      Adjunto no disponible
                    </span>
                  )
                }
                if (isReturnEvidenceVideo(ev.storage_path)) {
                  return (
                    <video
                      key={ev.id}
                      src={ev.signed_url}
                      controls
                      preload="metadata"
                      className="w-28 h-28 object-cover rounded-lg border bg-black dark:border-gray-800"
                    />
                  )
                }
                return (
                  <a key={ev.id} href={ev.signed_url} target="_blank" rel="noopener noreferrer" className="block">
                    <Image
                      src={ev.signed_url}
                      alt="Evidencia"
                      width={112}
                      height={112}
                      className="w-20 h-20 object-cover rounded-lg border dark:border-gray-800"
                      unoptimized
                    />
                  </a>
                )
              })}
            </div>
          )}
        </div>

        <p className="text-sm font-bold shrink-0">{formatMoney(item.unit_price * item.quantity)}</p>
      </div>
    </div>
  )
}
