import Link from 'next/link'
import type { ProductType } from '@/types/database'
import { DEFAULT_DASHBOARD_PERIOD, type DashboardPeriod } from '@/lib/dashboard/dashboard_period'
import { PRODUCT_RANK_SORTS, type ProductRankSort, type TopProduct } from '@/lib/dashboard/dashboard_products'

const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

const TYPE_LABEL: Record<ProductType, string> = { tshirt: 'Camiseta', cap: 'Gorra', combo: 'Combo' }
const SORT_LABEL: Record<ProductRankSort, string> = {
  unidades: 'Más vendidos',
  facturacion: 'Mayor facturación',
}

function hrefFor(period: DashboardPeriod, sort: ProductRankSort): string {
  const params = new URLSearchParams()
  if (period !== DEFAULT_DASHBOARD_PERIOD) params.set('period', period)
  if (sort !== 'unidades') params.set('top', sort)
  const qs = params.toString()
  return qs ? `/admin?${qs}` : '/admin'
}

// Productos destacados — información COMERCIAL (unidades / facturación), no
// inventario ni CRUD. Se agrupan por el nombre congelado de la compra.
export default function TopProductsCard({
  products,
  sort,
  period,
}: {
  products: TopProduct[]
  sort: ProductRankSort
  period: DashboardPeriod
}) {
  return (
    <>
      <div className="flex gap-1 rounded-lg border border-gray-200 dark:border-gray-800 p-1 mb-4 w-fit">
        {PRODUCT_RANK_SORTS.map((option) => (
          <Link
            key={option}
            href={hrefFor(period, option)}
            aria-current={option === sort ? 'true' : undefined}
            className={`px-2.5 py-1 rounded-md text-xs transition ${
              option === sort
                ? 'bg-black text-white dark:bg-white dark:text-black font-medium'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            {SORT_LABEL[option]}
          </Link>
        ))}
      </div>

      {products.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">
          Aún no hay productos vendidos en este período.
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 -my-2">
          {products.map((product, index) => (
            <li key={`${product.name}-${index}`} className="flex items-center gap-3 py-2.5">
              <span className="shrink-0 w-5 text-sm font-semibold tabular-nums text-gray-400 dark:text-gray-500">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-gray-800 dark:text-gray-200 truncate">{product.name}</span>
                <span className="block text-xs text-gray-400 dark:text-gray-500">{TYPE_LABEL[product.productType]}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-medium tabular-nums text-gray-900 dark:text-gray-100">
                  {sort === 'unidades'
                    ? `${product.units.toLocaleString('es-CO')} u.`
                    : currencyFmt.format(product.revenue)}
                </span>
                <span className="block text-xs text-gray-400 dark:text-gray-500 tabular-nums">
                  {sort === 'unidades'
                    ? currencyFmt.format(product.revenue)
                    : `${product.units.toLocaleString('es-CO')} u.`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}
