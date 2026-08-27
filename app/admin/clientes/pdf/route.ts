import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/auth/require_admin'
import { AppError } from '@/lib/errors/app_error'
import { getAllAdminCustomersForExport } from '@/lib/services/admin_customers_service'
import { buildCustomersPdf } from '@/lib/pdf/customers_pdf'
import {
  CUSTOMER_FILTER_LABELS,
  IMPLEMENTED_CUSTOMER_FILTER_KEYS,
  parseCustomerFilters,
} from '@/lib/constants/customer_filters'

// GET /admin/clientes/pdf?q=...&f=...
//
// Descarga TODOS los clientes del filtro/búsqueda actuales (no solo la
// página visible) en un PDF con formato card. Todo server-side:
//   - requireAdmin() antes de nada (la ruta es alcanzable directamente);
//   - la lista completa se pagina contra la RPC admin_list_customers con la
//     service_role key (getAllAdminCustomersForExport) — el navegador nunca
//     recibe la lista, solo el PDF;
//   - 0 resultados -> 409 con mensaje (no se genera un PDF vacío en silencio).

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    await requireAdmin()
  } catch (err) {
    const status = err instanceof AppError && err.status ? err.status : 403
    return new Response('No autorizado', { status })
  }

  const sp = request.nextUrl.searchParams
  const q = sp.get('q')?.trim() || ''
  const filters = sp.has('f')
    ? parseCustomerFilters(sp.get('f'))
    : [...IMPLEMENTED_CUSTOMER_FILTER_KEYS]

  const { items, total, truncated } = await getAllAdminCustomersForExport({
    search: q || undefined,
    filters,
  })

  if (items.length === 0) {
    return new Response(
      q
        ? 'No hay clientes que coincidan con estos filtros y búsqueda.'
        : 'No hay clientes para los filtros seleccionados.',
      { status: 409 }
    )
  }

  const filterSummary = [
    filters.map((key) => CUSTOMER_FILTER_LABELS[key]).join(' + ') || 'Ninguno',
    q ? `búsqueda "${q}"` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const pdf = await buildCustomersPdf(items, {
    filterSummary,
    generatedAt: new Date(),
    total,
    truncated,
  })

  const dateSuffix = new Date().toISOString().slice(0, 10)

  return new Response(pdf as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="clientes-${dateSuffix}.pdf"`,
      'Cache-Control': 'no-store',
    },
  })
}
