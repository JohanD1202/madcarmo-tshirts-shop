import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/auth/require_admin'
import { AppError } from '@/lib/errors/app_error'
import { getAllAdminStockRowsForExport } from '@/lib/services/stock_service'
import { buildStockPdf } from '@/lib/pdf/stock_pdf'
import {
  ADMIN_STOCK_AVAILABILITY_VALUES,
  ADMIN_STOCK_PRODUCT_TYPE_VALUES,
  ADMIN_STOCK_AVAILABILITY_LABELS,
  ADMIN_STOCK_PRODUCT_TYPE_LABELS,
} from '@/lib/constants/inventory_movements'
import type { AdminStockAvailabilityFilter, AdminStockProductTypeFilter } from '@/types/database'

// GET /admin/stock/pdf?q=...&availability=...&product_type=...&made_to_order=1&sale=1&category=...&gender=...&tag=...
//
// Descarga TODO el stock del filtro actual (no solo la página visible) en
// un PDF de tabla — mismo patrón exacto que /admin/clientes/pdf:
//   - requireAdmin() antes de nada (la ruta es alcanzable directamente);
//   - getAllAdminStockRowsForExport resuelve TODO en memoria (nunca pagina
//     contra Postgres, ver stock_service.ts) — el navegador nunca recibe la
//     lista, solo el PDF ya armado;
//   - 0 resultados -> 409 con mensaje (nunca un PDF vacío en silencio).
//
// Parseo de filtros idéntico a app/admin/stock/page.tsx (mismos nombres de
// query param), para que "Descargar en PDF" exporte exactamente lo que la
// vista actual está mostrando.

export const dynamic = 'force-dynamic'

function toArray(value: string[]): string[] {
  return value.filter((v) => v.trim().length > 0)
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin()
  } catch (err) {
    const status = err instanceof AppError && err.status ? err.status : 403
    return new Response('No autorizado', { status })
  }

  const sp = request.nextUrl.searchParams
  const q = sp.get('q')?.trim() || ''

  const availabilityRaw = sp.get('availability') ?? ''
  const availability: AdminStockAvailabilityFilter = ADMIN_STOCK_AVAILABILITY_VALUES.includes(
    availabilityRaw as AdminStockAvailabilityFilter
  )
    ? (availabilityRaw as AdminStockAvailabilityFilter)
    : 'all'

  const productTypeRaw = sp.get('product_type') ?? ''
  const productType: AdminStockProductTypeFilter = ADMIN_STOCK_PRODUCT_TYPE_VALUES.includes(
    productTypeRaw as AdminStockProductTypeFilter
  )
    ? (productTypeRaw as AdminStockProductTypeFilter)
    : 'all'

  const madeToOrder = sp.get('made_to_order') === '1'
  const onlySale = sp.get('sale') === '1'
  const categoryIds = toArray(sp.getAll('category'))
  const genderIds = toArray(sp.getAll('gender'))
  const tagIds = toArray(sp.getAll('tag'))

  const rows = await getAllAdminStockRowsForExport({
    search: q || undefined,
    availability,
    productType,
    categoryIds: categoryIds.length ? categoryIds : undefined,
    genderIds: genderIds.length ? genderIds : undefined,
    tagIds: tagIds.length ? tagIds : undefined,
    madeToOrder: madeToOrder || undefined,
    onlySale: onlySale || undefined,
  })

  if (rows.length === 0) {
    return new Response('No hay stock que coincida con estos filtros.', { status: 409 })
  }

  const filterSummary =
    [
      `Disponibilidad: ${ADMIN_STOCK_AVAILABILITY_LABELS[availability]}`,
      `Tipo: ${ADMIN_STOCK_PRODUCT_TYPE_LABELS[productType]}`,
      madeToOrder ? 'Bajo pedido' : null,
      onlySale ? 'En Sale' : null,
      categoryIds.length ? `${categoryIds.length} colección${categoryIds.length === 1 ? '' : 'es'}` : null,
      genderIds.length ? `${genderIds.length} género${genderIds.length === 1 ? '' : 's'}` : null,
      tagIds.length ? `${tagIds.length} etiqueta${tagIds.length === 1 ? '' : 's'}` : null,
      q ? `búsqueda "${q}"` : null,
    ]
      .filter(Boolean)
      .join(' · ')

  const pdf = await buildStockPdf(rows, {
    filterSummary,
    generatedAt: new Date(),
    total: rows.length,
  })

  const dateSuffix = new Date().toISOString().slice(0, 10)

  return new Response(pdf as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="stock-${dateSuffix}.pdf"`,
      'Cache-Control': 'no-store',
    },
  })
}
