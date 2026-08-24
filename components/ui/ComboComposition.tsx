import type { AdminOrderItemCombo } from '@/types/database'
import VariantDisplay from './VariantDisplay'

type ComboCompositionProps = {
  combo: AdminOrderItemCombo
  className?: string
}

// Desglose "Camisetas: / Gorras:" de un Combo — cantidad + nombre +
// referencia, y debajo (siempre en su propia línea, nunca compartiendo fila
// con el nombre) el círculo+Color y, si aplica, la Talla. Extraído de
// components/admin/OrderItemRow.tsx (Admin → Pedidos y /rastrear-pedido,
// que ya lo usaban) para reutilizarse tal cual también en el drawer del
// carrito y el checkout (CartItemRow.tsx / CheckoutSummaryItem.tsx, vía
// ComboCompositionToggle.tsx) — ÚNICA representación de "qué mostrar por
// componente de un Combo" en los cuatro lugares donde se ve (más el PDF,
// que traduce esta misma regla a las primitivas de jsPDF en order_pdf.ts,
// y el HTML de los correos en lib/email/templates/layout.ts) — nunca una
// segunda implementación de este desglose.
//
// Antes existía un `itemLayout` ('inline' | 'stacked'): 'inline' ponía el
// nombre/referencia y el círculo+Color en la MISMA fila cuando el ancho
// alcanzaba (flex-wrap), dejando el desglose de Admin/rastreo sin la
// separación de línea que pedía el requisito ("Nombre... / debajo Color").
// 'stacked' (la que ya usaba el carrito/checkout) sí cumplía, así que se
// unificó: ahora todos los llamadores obtienen ese único comportamiento,
// sin una segunda variante que pueda volver a divergir.
//
// Las camisetas de un Combo NUNCA muestran su propia "Talla" acá: la talla
// del Combo (una sola, aplicada a todas sus camisetas — combo_tshirt_items
// no tiene columna de talla propia, ver COMMENT ON TABLE
// combo_tshirt_items en 20260829000000_combos.sql) ya se muestra UNA vez
// más arriba, junto al item principal del Combo (ver VariantDisplay en
// OrderItemRow.tsx / renderVariantLines en layout.ts). Las gorras del
// Combo sí muestran su propia "Talla: U" (talla universal fija, ver
// comentario de combo.size en esa misma migración), en su propia línea
// (nunca junto a "Color" — VariantDisplay ya separa color y talla en
// líneas distintas).
export default function ComboComposition({ combo, className = '' }: ComboCompositionProps) {
  if (combo.tshirtItems.length === 0 && combo.capItems.length === 0) return null

  return (
    <div className={`flex flex-col gap-2 text-sm text-gray-600 dark:text-gray-400 ${className}`}>
      {combo.tshirtItems.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-base font-bold text-gray-900 dark:text-gray-100">Camisetas:</span>
          {combo.tshirtItems.map((tshirtItem) => (
            <div key={tshirtItem.id} className="flex flex-col gap-1">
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
            <div key={capItem.id} className="flex flex-col gap-1">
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
