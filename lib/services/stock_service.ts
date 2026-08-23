import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type {
  AdminStockFilters,
  AdminStockPageParams,
  AdminStockPageResult,
  AdminVariantStockRow,
  AdminSetVariantStockResult,
  InventoryMovement,
  Size,
  StockProductType,
  StockReservationSettings,
} from '@/types/database'

// Vista de solo lectura (ver 20260909040000_admin_variant_stock_unified.sql),
// no una tabla — una fila por variante de camiseta O gorra (columna
// product_type distingue cuál), ya aplanada para poder buscar/filtrar/
// paginar con PostgREST normal, mismo patrón que `orders` en
// orders_service.ts. Reemplaza a admin_tshirt_variant_stock (Fase 2/3,
// solo camisetas).
const VIEW = 'admin_variant_stock'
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
  return `product_name.ilike.%${term}%,product_reference.ilike.%${term}%`
}

// Listado de Admin -> Stock: una fila por variante (producto+color+talla),
// camiseta o gorra. available=NULL (is_managed=false) = variante sin fila
// en tshirt_variant_stock/cap_variant_stock todavía ("no gestionada") —
// partición completa de los 4 filtros posibles de disponibilidad, ver
// AdminStockAvailabilityFilter en types/database.ts. productType (Fase 4A)
// es un filtro independiente, combinado con AND.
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
  if (filters.availability === 'available') query = query.gt('available', 0).eq('is_low_stock', false)
  if (filters.availability === 'low_stock') query = query.eq('is_low_stock', true)
  if (filters.availability === 'out_of_stock') query = query.eq('is_out_of_stock', true)
  if (filters.availability === 'not_managed') query = query.eq('is_managed', false)
  if (filters.productType && filters.productType !== 'all') query = query.eq('product_type', filters.productType)

  const { data, error, count } = await query
    .order('product_type', { ascending: true })
    .order('product_name', { ascending: true })
    .order('color', { ascending: true })
    .order('size', { ascending: true })
    .range(from, to)

  handleError(error)

  return { items: (data ?? []) as AdminVariantStockRow[], total: count ?? 0 }
}

// Única forma de modificar on_hand de una camiseta: delega TODA la
// validación/atomicidad (autorización, on_hand >= reserved, registro del
// movimiento) a admin_set_tshirt_variant_stock — este wrapper no repite
// ninguna regla de negocio, solo traduce el resultado/error de Postgres.
export async function setTshirtVariantStock(
  variantId: string,
  newOnHand: number,
  note?: string
): Promise<AdminSetVariantStockResult> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .rpc('admin_set_tshirt_variant_stock', {
      p_variant_id: variantId,
      p_new_on_hand: newOnHand,
      p_note: note ?? null,
    })
    .single()

  handleError(error)

  return data as AdminSetVariantStockResult
}

// Fase 4A — copia exacta de setTshirtVariantStock, delegando en
// admin_set_cap_variant_stock. Dos funciones paralelas (no una sola con un
// parámetro de tipo) porque las RPC de Postgres subyacentes también son
// dos funciones paralelas (mismo criterio de "una tabla/función por tipo
// de producto" que ya usa todo este proyecto para tshirt/cap).
export async function setCapVariantStock(
  variantId: string,
  newOnHand: number,
  note?: string
): Promise<AdminSetVariantStockResult> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .rpc('admin_set_cap_variant_stock', {
      p_variant_id: variantId,
      p_new_on_hand: newOnHand,
      p_note: note ?? null,
    })
    .single()

  handleError(error)

  return data as AdminSetVariantStockResult
}

// Lectura puntual de inventario ACTUAL para prellenar los formularios de
// creación/edición/carga masiva de camisetas y gorras (ver plan de
// inventario por variante) — una sola consulta contra la MISMA vista
// admin_variant_stock que ya usa /admin/stock, nunca una tabla/fuente de
// verdad nueva. `on_hand` viene NULL cuando la variante todavía no está
// gestionada (nunca se convierte a 0 acá: el llamador decide si eso se
// muestra vacío o con un indicador de "sin gestionar").
export async function getVariantStockMap(
  productType: StockProductType,
  variantIds: string[]
): Promise<Map<string, number | null>> {
  if (variantIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data, error } = await supabase
    .from(VIEW)
    .select('variant_id, on_hand')
    .eq('product_type', productType)
    .in('variant_id', variantIds)

  handleError(error)

  return new Map((data ?? []).map((row) => [row.variant_id as string, row.on_hand as number | null]))
}

// Inventario real (talla + color + disponible) de TODAS las variantes de
// UNA camiseta — usado por ComboProductsPicker (vía useReferenceSlots) para
// mostrar, de solo lectura, "Inventario disponible" del color elegido en
// Nuevo/Editar Combo, y para calcular ahí mismo la intersección de tallas
// entre las camisetas del combo (ver tarea "Inventario para combos"). Misma
// vista admin_variant_stock que ya usa getAdminStockPage/getVariantStockMap
// — no es una fuente de verdad nueva, solo otra proyección de sus filas.
// Una fila por tshirt_variants existente (JOIN interno en la vista): que una
// talla aparezca acá es la señal de "esta talla existe para este color",
// independiente de si `available` es 0 o no gestionado (`isManaged=false`,
// nunca convertido a 0 acá — el llamador decide cómo mostrar ese caso).
export type TshirtVariantInventoryRow = { color: string; size: Size; available: number | null; isManaged: boolean }

export async function getTshirtVariantInventory(tshirtId: string): Promise<TshirtVariantInventoryRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from(VIEW)
    .select('color, size, available, is_managed')
    .eq('product_type', 'tshirt')
    .eq('product_id', tshirtId)

  handleError(error)

  return (data ?? []).map((row) => ({
    color: row.color as string,
    size: row.size as Size,
    available: row.available as number | null,
    isManaged: row.is_managed as boolean,
  }))
}

// Copia exacta de getTshirtVariantInventory para gorras (product_type='cap'
// en la misma vista admin_variant_stock) — una gorra siempre tiene una
// única variante (size='U', ver cap_variants_cap_id_size_key), así que esto
// devuelve como mucho una fila, pero se mantiene la misma forma que la de
// camisetas para poder reutilizar exactamente el mismo cálculo de
// "Combos disponibles" (ver lib/combos/combo_draft_availability.ts) sin
// distinguir tipos de producto en esa capa.
export async function getCapVariantInventory(capId: string): Promise<TshirtVariantInventoryRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from(VIEW)
    .select('color, size, available, is_managed')
    .eq('product_type', 'cap')
    .eq('product_id', capId)

  handleError(error)

  return (data ?? []).map((row) => ({
    color: row.color as string,
    size: row.size as Size,
    available: row.available as number | null,
    isManaged: row.is_managed as boolean,
  }))
}

export async function getVariantInventoryMovements(productType: StockProductType, variantId: string): Promise<InventoryMovement[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('inventory_movements')
    .select('*')
    .eq('variant_id', variantId)
    .eq('product_type', productType)
    .order('created_at', { ascending: false })
    .limit(MOVEMENTS_LIMIT)

  handleError(error)

  return (data ?? []) as InventoryMovement[]
}

// Umbral de "últimas unidades" (Fase 3, compartido por camisetas y gorras
// desde Fase 4A) — lectura directa de stock_reservation_settings,
// protegida por su policy "admin can view" ya existente (ver Fase 1): sin
// cambio de RLS, sin función nueva para leerlo.
export async function getLowStockThreshold(): Promise<number> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('stock_reservation_settings')
    .select('low_stock_threshold')
    .eq('id', 1)
    .single()

  handleError(error)

  return (data as Pick<StockReservationSettings, 'low_stock_threshold'>).low_stock_threshold
}

// Única forma de cambiar el umbral: delega la validación/autorización a
// admin_set_low_stock_threshold (mismo patrón que setTshirtVariantStock).
export async function setLowStockThreshold(threshold: number): Promise<number> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('admin_set_low_stock_threshold', { p_threshold: threshold })

  handleError(error)

  return data as number
}
