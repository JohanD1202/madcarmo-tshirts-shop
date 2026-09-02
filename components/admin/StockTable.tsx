'use client'

import { useState } from 'react'
import Image from 'next/image'
import type { AdminStockProductRow } from '@/types/database'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import ProductStockAdjustModal from './ProductStockAdjustModal'
import ComboStockModal from './ComboStockModal'

type StockTableProps = {
  rows: AdminStockProductRow[]
}

const PRODUCT_TYPE_LABELS: Record<AdminStockProductRow['product_type'], string> = {
  tshirt: 'Camiseta',
  cap: 'Gorra',
  combo: 'Combo',
}

// Agotado (is_out_of_stock) / Últimas unidades (is_low_stock) / Disponible /
// No gestionado (is_managed=false) — los cuatro estados de siempre (ver
// AdminStockAvailabilityFilter), ahora calculados a nivel de PRODUCTO
// (suma de todas sus variantes gestionadas, o disponibilidad derivada de
// get_combo_availability para un Combo — ver getAdminStockProductsPage),
// no por variante individual.
function StockStatusBadge({ row }: { row: AdminStockProductRow }) {
  if (!row.is_managed) {
    return (
      <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500">
        No gestionado
      </span>
    )
  }

  if (row.is_out_of_stock) {
    return (
      <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400">
        Agotado
      </span>
    )
  }

  if (row.is_low_stock) {
    // En móvil "Últimas" y "unidades · N" van en dos renglones (el salto
    // explícito se desactiva en `md+`, donde la tabla tiene espacio de
    // sobra y la etiqueta sigue en una sola línea como antes).
    return (
      <span className="text-xs px-2 py-1 rounded-full text-center leading-tight md:whitespace-nowrap bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400">
        Últimas <br className="md:hidden" />unidades · {row.available}
      </span>
    )
  }

  return (
    <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400">
      Disponible · {row.available}
    </span>
  )
}

function ProductTypeBadge({ productType }: { productType: AdminStockProductRow['product_type'] }) {
  return (
    <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
      {PRODUCT_TYPE_LABELS[productType]}
    </span>
  )
}

// Listado de Admin -> Stock: una fila por PRODUCTO (camiseta, gorra o
// Combo), no por variante — ver getAdminStockProductsPage. El detalle de
// color/talla de cada variante ya no se muestra acá (ver tarea "Stock por
// producto"): vive únicamente dentro de "Actualizar Stock"
// (ProductStockAdjustModal), que también reemplaza al antiguo botón
// separado "Ver movimientos" (el historial ahora está dentro de ese mismo
// modal). Un Combo abre ComboStockModal en su lugar (solo informativo, sin
// inventario propio que editar) — un único botón "Actualizar Stock",
// siempre visible, decide cuál según `row.product_type`.
export default function StockTable({ rows }: StockTableProps) {
  const [activeRow, setActiveRow] = useState<AdminStockProductRow | null>(null)

  const adjustingRow = activeRow && activeRow.product_type !== 'combo' ? activeRow : null
  const comboRow = activeRow && activeRow.product_type === 'combo' ? activeRow : null

  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Producto</th>
              <th className="text-left px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Tipo</th>
              <th className="text-left px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Precio</th>
              <th className="text-left px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
              <th className="text-right px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.product_type}-${row.product_id}`}
                className="border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition"
              >
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    {row.image_url ? (
                      <Image
                        src={row.image_url}
                        alt={row.product_name}
                        width={40}
                        height={40}
                        className="rounded-lg object-cover w-10 h-10 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium truncate max-w-[160px]">{row.product_name}</p>
                      <TshirtReferenceBadge reference={row.product_reference} size="sm" className="mt-0.5" />
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4">
                  <ProductTypeBadge productType={row.product_type} />
                </td>
                <td className="px-4 py-4 text-gray-600 dark:text-gray-400 font-bold whitespace-nowrap">${row.price.toLocaleString('es-CO')}</td>
                <td className="px-4 py-4">
                  <StockStatusBadge row={row} />
                </td>
                <td className="px-4 py-4">
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setActiveRow(row)}
                      className="px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition whitespace-nowrap"
                    >
                      Actualizar Stock
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {rows.map((row) => (
          <div
            key={`${row.product_type}-${row.product_id}`}
            className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-3">
              {row.image_url ? (
                <Image src={row.image_url} alt={row.product_name} width={40} height={40} className="rounded-lg object-cover w-10 h-10 shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium truncate">{row.product_name}</p>
                  <ProductTypeBadge productType={row.product_type} />
                </div>
                <TshirtReferenceBadge reference={row.product_reference} size="sm" className="mt-0.5" />
                <p className="text-gray-600 dark:text-gray-400 text-sm font-bold mt-1">${row.price.toLocaleString('es-CO')}</p>
              </div>
              <StockStatusBadge row={row} />
            </div>

            <button
              type="button"
              onClick={() => setActiveRow(row)}
              className="w-full px-3 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
            >
              Actualizar Stock
            </button>
          </div>
        ))}
      </div>

      <ProductStockAdjustModal open={adjustingRow !== null} row={adjustingRow} onClose={() => setActiveRow(null)} />
      <ComboStockModal open={comboRow !== null} row={comboRow} onClose={() => setActiveRow(null)} />
    </>
  )
}
