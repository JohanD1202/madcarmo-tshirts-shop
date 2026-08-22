import Image from 'next/image'
import type { AdminOrderItem } from '@/types/database'
import { formatMoney } from '@/lib/utils/format_money'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'

// Una fila de "Productos" de un pedido — imagen, nombre, referencia,
// color/talla y, si el item es un Combo, el desglose real de sus
// componentes (Camisetas/Gorras, cada uno con cantidad + referencia +
// color). Compartido entre Admin → Pedidos
// (app/admin/pedidos/[id]/page.tsx) y el rastreo público
// (components/storefront/OrderTrackingResult.tsx) — mismo nivel de detalle
// en los dos, nunca una segunda implementación de esta fila. Vive en
// components/admin/ (no components/ui/) siguiendo el mismo criterio ya
// usado por OrderStatusBadge (components/admin/OrderStatusBadges.tsx),
// también reutilizado tal cual desde el rastreo público: la UI de pedidos
// es compartida aunque el dato que la alimenta venga de un flujo admin o
// uno público (getAdminOrder / getOrderTracking, ambos resuelven el mismo
// AdminOrderItem vía resolveOrderItemsDetail en orders_service.ts).
export default function OrderItemRow({ item }: { item: AdminOrderItem }) {
  return (
    <div className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      {item.image_url ? (
        <Image
          src={item.image_url}
          alt={item.product_name ?? 'Producto'}
          width={56}
          height={56}
          className="w-14 h-14 object-cover rounded-lg shrink-0"
        />
      ) : (
        <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
      )}

      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{item.product_name ?? 'Producto eliminado'}</p>
        {item.product_reference && <TshirtReferenceBadge reference={item.product_reference} className="mt-0.5" />}
        <div className="mt-1.5">
          <VariantDisplay color={item.color} size={item.size} displaySize="md" />
        </div>

        {item.product_type === 'combo' && item.combo && (
          <div className="mt-2 flex flex-col gap-2 text-sm text-gray-600 dark:text-gray-400">
            {item.combo.tshirtItems.length > 0 && (
              <div className="flex flex-col gap-1">
                {/* text-base font-bold: mismo tamaño que "Talla: X" del item
                    principal (VariantDisplay displaySize="md", ver
                    LABEL_TEXT.md en VariantDisplay.tsx) — pedido explícito,
                    no un valor arbitrario. */}
                <span className="text-base font-bold text-gray-900 dark:text-gray-100">Camisetas:</span>
                {item.combo.tshirtItems.map((tshirtItem) => (
                  <div key={tshirtItem.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      {tshirtItem.quantity} {tshirtItem.name} (Referencia: {tshirtItem.reference})
                    </span>
                    {/* size={item.size}: todas las camisetas de un Combo
                        comparten la talla del propio item de pedido —
                        combo_tshirt_items no tiene columna de talla propia
                        (ver COMMENT ON TABLE combo_tshirt_items en
                        20260829000000_combos.sql). */}
                    {tshirtItem.color && (
                      <VariantDisplay color={tshirtItem.color} size={item.size} layout="inline" displaySize="sm" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {item.combo.capItems.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-base font-bold text-gray-900 dark:text-gray-100">Gorras:</span>
                {item.combo.capItems.map((capItem) => (
                  <div key={capItem.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      {capItem.quantity} {capItem.name} (Referencia: {capItem.reference})
                    </span>
                    {/* size="U": las gorras de un Combo siempre usan la
                        talla universal (mismo criterio que CapPurchasePanel
                        — ver createCap en caps_service.ts), nunca la talla
                        del Combo (esa solo aplica a camisetas). */}
                    <VariantDisplay color={capItem.color} colorHex={capItem.color_hex} size="U" layout="inline" displaySize="sm" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="text-sm text-gray-600 dark:text-gray-400 text-right shrink-0">
        <p>
          {item.quantity} × <span className="font-bold">{formatMoney(item.unit_price)}</span>
        </p>
        <p className="font-bold text-black dark:text-gray-100">{formatMoney(item.quantity * item.unit_price)}</p>
      </div>
    </div>
  )
}
