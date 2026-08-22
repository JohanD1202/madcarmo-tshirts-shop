'use client'

import { useState } from 'react'
import Image from 'next/image'
import { History } from 'lucide-react'
import type { AdminVariantStockRow } from '@/types/database'
import StockAdjustModal from './StockAdjustModal'
import StockMovementsDrawer from './StockMovementsDrawer'

type StockTableProps = {
  rows: AdminVariantStockRow[]
}

const PRODUCT_TYPE_LABELS: Record<AdminVariantStockRow['product_type'], string> = {
  tshirt: 'Camiseta',
  cap: 'Gorra',
}

// Agotado (is_out_of_stock) / Últimas unidades (is_low_stock, Fase 3) /
// Disponible / No gestionado (is_managed=false, ver Fase 1 "variante sin
// fila = disponibilidad ilimitada") — los cuatro estados de la
// especificación, sección 2/4/7/12. Mismo criterio para camisetas y
// gorras desde Fase 4A (AdminVariantStockRow ya trae ambas unificadas).
function StockStatusBadge({ row }: { row: AdminVariantStockRow }) {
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
    return (
      <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400">
        Últimas unidades · {row.available}
      </span>
    )
  }

  return (
    <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400">
      Disponible · {row.available}
    </span>
  )
}

function ProductTypeBadge({ productType }: { productType: AdminVariantStockRow['product_type'] }) {
  return (
    <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
      {PRODUCT_TYPE_LABELS[productType]}
    </span>
  )
}

// Listado unificado de camisetas y gorras (Fase 4A, ver
// admin_variant_stock) — solo lectura + dos acciones por fila (Actualizar
// stock / Ver movimientos), cada una en su propio modal controlado desde
// acá — mismo patrón que TshirtList/OrdersTable delegan sus piezas
// interactivas a client components propios en vez de convertir toda la
// fila en estado. StockAdjustModal/StockMovementsDrawer reciben la fila
// completa (incluido product_type) y despachan a la RPC/consulta
// correspondiente — este componente no necesita saber cuál.
export default function StockTable({ rows }: StockTableProps) {
  const [adjustingRow, setAdjustingRow] = useState<AdminVariantStockRow | null>(null)
  const [historyRow, setHistoryRow] = useState<AdminVariantStockRow | null>(null)

  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Producto</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Tipo</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Color / Talla</th>
              <th className="text-right px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Stock físico</th>
              <th className="text-right px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Reservado</th>
              <th className="text-right px-4 py-4 font-medium text-gray-500 dark:text-gray-400">Disponible</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
              <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.product_type}-${row.variant_id}`} className="border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition">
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
                      <p className="font-medium truncate max-w-[220px]">{row.product_name}</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">{row.product_reference}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <ProductTypeBadge productType={row.product_type} />
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-gray-600 dark:text-gray-400">
                  {row.color} / {row.size}
                </td>
                <td className="px-4 py-4 text-right font-medium">{row.is_managed ? row.on_hand : '—'}</td>
                <td className="px-4 py-4 text-right text-gray-600 dark:text-gray-400">{row.is_managed ? row.reserved : '—'}</td>
                <td className="px-4 py-4 text-right font-medium">{row.is_managed ? row.available : '—'}</td>
                <td className="px-6 py-4">
                  <StockStatusBadge row={row} />
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center justify-end gap-2">
                    {row.is_managed && (
                      <button
                        type="button"
                        onClick={() => setHistoryRow(row)}
                        title="Ver movimientos"
                        aria-label="Ver movimientos"
                        className="p-2 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 dark:text-gray-500 dark:hover:text-gray-100 dark:hover:bg-gray-800 transition"
                      >
                        <History size={16} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAdjustingRow(row)}
                      className="px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                    >
                      {row.is_managed ? 'Actualizar stock' : 'Activar inventario'}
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
          <div key={`${row.product_type}-${row.variant_id}`} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-3">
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
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  {row.product_reference} · {row.color} / {row.size}
                </p>
              </div>
              <StockStatusBadge row={row} />
            </div>

            {row.is_managed && (
              <div className="grid grid-cols-3 gap-2 text-center bg-gray-50 dark:bg-gray-800 rounded-lg p-2">
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Físico</p>
                  <p className="text-sm font-semibold">{row.on_hand}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Reservado</p>
                  <p className="text-sm font-semibold">{row.reserved}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Disponible</p>
                  <p className="text-sm font-semibold">{row.available}</p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdjustingRow(row)}
                className="flex-1 px-3 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
              >
                {row.is_managed ? 'Actualizar stock' : 'Activar inventario'}
              </button>
              {row.is_managed && (
                <button
                  type="button"
                  onClick={() => setHistoryRow(row)}
                  aria-label="Ver movimientos"
                  className="p-2 rounded-lg border dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  <History size={16} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <StockAdjustModal open={adjustingRow !== null} row={adjustingRow} onClose={() => setAdjustingRow(null)} />
      <StockMovementsDrawer open={historyRow !== null} row={historyRow} onClose={() => setHistoryRow(null)} />
    </>
  )
}
