import type { AdminOrderItemCombo } from '@/types/database'
import VariantDisplay from './VariantDisplay'

type ComboCompositionProps = {
  combo: AdminOrderItemCombo
  // 'inline' (default, sin cambios): nombre/referencia y círculo+color
  // comparten fila (se envuelve solo si no cabe) — layout ya usado en
  // Admin → Pedidos y /rastrear-pedido (OrderItemRow.tsx), sin tocar.
  // 'stacked': nombre/referencia en su propia línea, círculo+color+talla
  // siempre debajo en la suya — usado únicamente por el drawer del
  // carrito/checkout (ver ComboCompositionToggle.tsx), donde 'inline' dejaba
  // la Talla de una gorra pegada visualmente al nombre/referencia en vez de
  // mostrarse debajo.
  itemLayout?: 'inline' | 'stacked'
  className?: string
}

// Desglose "Camisetas: / Gorras:" de un Combo — cantidad + nombre +
// referencia + VariantDisplay (círculo relleno + Color + Talla) por cada
// componente. Extraído de components/admin/OrderItemRow.tsx (Admin →
// Pedidos y /rastrear-pedido, que ya lo usaban) para reutilizarse tal cual
// también en el drawer del carrito y el checkout (CartItemRow.tsx /
// CheckoutSummaryItem.tsx, vía ComboCompositionToggle.tsx) — MISMA
// presentación en los cuatro lugares donde se muestra el contenido de un
// Combo ya elegido, nunca una segunda implementación de este desglose.
// Las camisetas del Combo NUNCA muestran su propia "Talla" acá: la talla
// del Combo (una sola, aplicada a todas sus camisetas — combo_tshirt_items
// no tiene columna de talla propia, ver COMMENT ON TABLE
// combo_tshirt_items en 20260829000000_combos.sql) ya se muestra UNA vez
// más arriba, junto al item principal del Combo (ver VariantDisplay en
// OrderItemRow.tsx / renderVariantLines en layout.ts) — repetirla acá por
// cada camiseta era el bug que este componente corregía (ver requisito
// "eliminar la línea Talla que aparece dentro de cada camiseta del
// Combo"). Las gorras del Combo sí siguen mostrando su propia "Talla: U"
// (talla universal fija, ver comentario de combo.size en esa misma
// migración), en su propia línea (nunca junto a "Color" — ver
// VariantDisplay, que ya separa color y talla en líneas distintas).
export default function ComboComposition({ combo, itemLayout = 'inline', className = '' }: ComboCompositionProps) {
  if (combo.tshirtItems.length === 0 && combo.capItems.length === 0) return null

  const itemRowClassName = itemLayout === 'stacked' ? 'flex flex-col gap-1' : 'flex flex-wrap items-center gap-x-2 gap-y-1'

  return (
    <div className={`flex flex-col gap-2 text-sm text-gray-600 dark:text-gray-400 ${className}`}>
      {combo.tshirtItems.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-base font-bold text-gray-900 dark:text-gray-100">Camisetas:</span>
          {combo.tshirtItems.map((tshirtItem) => (
            <div key={tshirtItem.id} className={itemRowClassName}>
              <span>
                {tshirtItem.quantity} {tshirtItem.name} (Referencia: {tshirtItem.reference})
              </span>
              {tshirtItem.color && <VariantDisplay color={tshirtItem.color} layout="inline" displaySize="sm" />}
            </div>
          ))}
        </div>
      )}

      {combo.capItems.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-base font-bold text-gray-900 dark:text-gray-100">Gorras:</span>
          {combo.capItems.map((capItem) => (
            <div key={capItem.id} className={itemRowClassName}>
              <span>
                {capItem.quantity} {capItem.name} (Referencia: {capItem.reference})
              </span>
              <VariantDisplay color={capItem.color} colorHex={capItem.color_hex} size="U" layout="inline" displaySize="sm" />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
