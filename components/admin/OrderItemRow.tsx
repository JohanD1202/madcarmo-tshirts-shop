import Image from 'next/image'
import type { AdminOrderItem } from '@/types/database'
import { formatMoney } from '@/lib/utils/format_money'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboComposition from '@/components/ui/ComboComposition'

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
          <ComboComposition combo={item.combo} tshirtSize={item.size} className="mt-2" />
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
