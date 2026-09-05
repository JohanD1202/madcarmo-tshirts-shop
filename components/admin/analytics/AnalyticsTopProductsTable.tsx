import Link from 'next/link'
import type {
  AnalyticsPeriod,
  AnalyticsProductRow,
} from '@/lib/services/admin_analytics_service'

const numberFmt = new Intl.NumberFormat('es-CO')

export const PRODUCT_SORTS = ['views', 'cart', 'purchases'] as const
export type ProductSort = (typeof PRODUCT_SORTS)[number]

export function isProductSort(value: unknown): value is ProductSort {
  return value === 'views' || value === 'cart' || value === 'purchases'
}

const SORT_ACCESSOR: Record<ProductSort, (row: AnalyticsProductRow) => number> = {
  views: (row) => row.views,
  cart: (row) => row.addToCarts,
  purchases: (row) => row.purchases,
}

const COLUMNS: { sort: ProductSort; label: string }[] = [
  { sort: 'views', label: 'Vistas' },
  { sort: 'cart', label: 'Añadidos' },
  { sort: 'purchases', label: 'Compras' },
]

function SortLink({
  column,
  activeSort,
  period,
}: {
  column: { sort: ProductSort; label: string }
  activeSort: ProductSort
  period: AnalyticsPeriod
}) {
  const isActive = column.sort === activeSort
  return (
    <Link
      href={`/admin/analytics?period=${period}&sort=${column.sort}`}
      aria-current={isActive ? 'true' : undefined}
      className={`inline-flex items-center gap-1 transition ${
        isActive ? 'text-black dark:text-white font-semibold' : 'hover:text-black dark:hover:text-white'
      }`}
    >
      {column.label}
      {isActive && <span aria-hidden="true">↓</span>}
    </Link>
  )
}

// "Productos más vistos" — el Top 20 se obtiene de GA4 ordenado por VISTAS
// (itemsViewed). Cambiar el orden reordena ESAS 20 filas por otra métrica;
// no re-consulta el catálogo completo (ver reporte / Riesgos).
export default function AnalyticsTopProductsTable({
  products,
  period,
  sort,
}: {
  products: AnalyticsProductRow[]
  period: AnalyticsPeriod
  sort: ProductSort
}) {
  const rows = [...products].sort((a, b) => SORT_ACCESSOR[sort](b) - SORT_ACCESSOR[sort](a))

  return (
    <section>
      <h2 className="text-lg font-semibold mb-1">Productos más vistos</h2>
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
        Top 20 por vistas del período. Los enlaces de columna reordenan esas mismas filas.
      </p>

      {rows.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          Sin datos de producto para este período.
        </div>
      ) : (
        <>
          {/* Tabla — desktop */}
          <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Producto</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">item_id</th>
                  {COLUMNS.map((column) => (
                    <th
                      key={column.sort}
                      className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400"
                    >
                      <SortLink column={column} activeSort={sort} period={period} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.itemId} className="border-b dark:border-gray-800 last:border-0">
                    <td className="px-6 py-4">{row.itemName || '—'}</td>
                    <td className="px-6 py-4 font-mono text-xs text-gray-500 dark:text-gray-400">{row.itemId}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{numberFmt.format(row.views)}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{numberFmt.format(row.addToCarts)}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{numberFmt.format(row.purchases)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — mobile/tablet */}
          <div className="md:hidden flex flex-col gap-3">
            <div className="flex gap-2 text-xs text-gray-500 dark:text-gray-400">
              Ordenar:
              {COLUMNS.map((column) => (
                <SortLink key={column.sort} column={column} activeSort={sort} period={period} />
              ))}
            </div>
            {rows.map((row) => (
              <div
                key={row.itemId}
                className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4"
              >
                <p className="font-medium">{row.itemName || '—'}</p>
                <p className="font-mono text-xs text-gray-500 dark:text-gray-400 mb-3">{row.itemId}</p>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Vistas</p>
                    <p className="tabular-nums">{numberFmt.format(row.views)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Añadidos</p>
                    <p className="tabular-nums">{numberFmt.format(row.addToCarts)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Compras</p>
                    <p className="tabular-nums">{numberFmt.format(row.purchases)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
