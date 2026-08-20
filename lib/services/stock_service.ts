import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type {
  AdminStockFilters,
  AdminStockPageParams,
  AdminStockPageResult,
  AdminTshirtVariantStockRow,
  AdminSetTshirtVariantStockResult,
  InventoryMovement,
} from '@/types/database'

// Vista de solo lectura (ver 20260907000000_admin_stock_management.sql),
// no una tabla — una fila por variante de camiseta, ya aplanada para poder
// buscar/filtrar/paginar con PostgREST normal, mismo patrón que `orders`
// en orders_service.ts.
const VIEW = 'admin_tshirt_variant_stock'
const DEFAULT_PAGE_SIZE = 20
// "Mantenerlo simple" (ver especificación): últimos 50 movimientos por
// variante, sin paginación propia — suficiente para auditar un ajuste
// reciente sin construir un segundo listado paginado completo.
const MOVEMENTS_LIMIT = 50

// Mismo criterio de escape que buildNameOrReferenceFilter
// (tshirts_datasource_impl.ts) / buildOrdersSearchFilter (orders_service.ts):
// `.or()` usa la coma como separador de condiciones a nivel de PostgREST, así
// que un término con coma sin escapar cortaría el filtro en dos condiciones
// inválidas en vez de buscarse literalmente.
function buildStockSearchFilter(search: string): string {
  const term = search.replace(/,/g, '\\,')
  return `tshirt_name.ilike.%${term}%,tshirt_reference.ilike.%${term}%`
}

// Listado de Admin -> Stock: una fila por variante (producto+color+talla).
// available=NULL (is_managed=false) = variante sin fila en
// tshirt_variant_stock todavía ("no gestionada"), excluida tanto de
// availability='available' como de 'out_of_stock' (una comparación con NULL
// nunca es TRUE en Postgres) — solo aparece bajo 'all', que es exactamente
// el comportamiento que pide la especificación.
export async function getAdminStockPage(
  filters: AdminStockFilters,
  params: Partial<AdminStockPageParams> = {}
): Promise<AdminStockPageResult> {
  const supabase = await createClient()
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  let query = supabase.from(VIEW).select('*', { count: 'exact' })

  if (filters.search) query = query.or(buildStockSearchFilter(filters.search))
  if (filters.availability === 'available') query = query.gt('available', 0)
  if (filters.availability === 'out_of_stock') query = query.eq('available', 0)

  const { data, error, count } = await query
    .order('tshirt_name', { ascending: true })
    .order('color', { ascending: true })
    .order('size', { ascending: true })
    .range(from, to)

  handleError(error)

  return { items: (data ?? []) as AdminTshirtVariantStockRow[], total: count ?? 0 }
}

// Única forma de modificar on_hand: delega TODA la validación/atomicidad
// (autorización, on_hand >= reserved, registro del movimiento) a
// admin_set_tshirt_variant_stock — este wrapper no repite ninguna regla de
// negocio, solo traduce el resultado/error de Postgres.
export async function setTshirtVariantStock(
  variantId: string,
  newOnHand: number,
  note?: string
): Promise<AdminSetTshirtVariantStockResult> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .rpc('admin_set_tshirt_variant_stock', {
      p_variant_id: variantId,
      p_new_on_hand: newOnHand,
      p_note: note ?? null,
    })
    .single()

  handleError(error)

  return data as AdminSetTshirtVariantStockResult
}

export async function getVariantInventoryMovements(variantId: string): Promise<InventoryMovement[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('inventory_movements')
    .select('*')
    .eq('variant_id', variantId)
    .eq('product_type', 'tshirt')
    .order('created_at', { ascending: false })
    .limit(MOVEMENTS_LIMIT)

  handleError(error)

  return (data ?? []) as InventoryMovement[]
}
