import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { getAdminTshirtsPage } from '@/lib/services/tshirts_service'
import { getAdminCapsPage } from '@/lib/services/caps_service'
import { getAdminCombosPage } from '@/lib/services/combos_service'
import { getTshirtIdsOnSale, getCapIdsOnSale, getComboIdsOnSale } from '@/lib/services/promotions_service'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import { comboSizeKeys, isComboFullyOutOfStock } from '@/lib/combos/combo_stock_status'
import { aggregateVariantStock, type AggregatedVariantStock } from '@/lib/stock/variant_stock_aggregate'
import type {
  AdminStockFilters,
  AdminStockPageParams,
  AdminStockProductsPageResult,
  AdminStockProductRow,
  AdminStockProductType,
  AdminVariantStockRow,
  AdminSetVariantStockResult,
  ComboAvailability,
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

// Todas las filas de admin_variant_stock (una por variante real) de UN
// conjunto de productos del mismo tipo — reutilizada tanto para agregar el
// inventario de Admin -> Stock a nivel de PRODUCTO (ver
// getAdminStockProductsPage, que la llama con todos los ids filtrados de
// una vez) como para poblar el modal "Actualizar Stock" de un producto
// puntual (ver getAdminVariantStockRowsForProduct, que la llama con un
// único id) — una sola consulta, nunca dos implementaciones distintas de
// "traer las variantes de un producto".
export async function getAdminVariantStockRowsForProducts(
  productType: StockProductType,
  productIds: string[]
): Promise<AdminVariantStockRow[]> {
  if (productIds.length === 0) return []

  const supabase = await createClient()
  const { data, error } = await supabase.from(VIEW).select('*').eq('product_type', productType).in('product_id', productIds)

  handleError(error)

  return (data ?? []) as AdminVariantStockRow[]
}

// Variantes reales (con su inventario) de UN producto puntual — usado por
// el modal "Actualizar Stock" (ver ProductStockAdjustModal.tsx) para
// mostrar/editar únicamente las tallas/colores que ya existen de esa
// camiseta o gorra, ordenadas igual que el resto de la grilla de variantes
// (color, luego talla) para que la agrupación por color quede estable.
export async function getAdminVariantStockRowsForProduct(
  productType: StockProductType,
  productId: string
): Promise<AdminVariantStockRow[]> {
  const rows = await getAdminVariantStockRowsForProducts(productType, [productId])
  return [...rows].sort((a, b) => a.color.localeCompare(b.color) || a.size.localeCompare(b.size))
}

// Disponibilidad agregada de un Combo (Admin -> Stock lo lista como
// producto más, ver getAdminStockProductsPage) traducida al mismo contrato
// AggregatedVariantStock que usan camisetas/gorras — un Combo nunca tiene
// inventario propio (on_hand/reserved siempre null acá, se derivan de sus
// componentes, ver get_combo_availability/combo_draft_availability.ts), así
// que solo `available`/is_managed/is_out_of_stock/is_low_stock tienen
// sentido. `available` = la disponibilidad más baja entre las tallas del
// Combo (mismo criterio "peor caso" que ya usa
// computeDraftComboAvailability en creación/edición); is_out_of_stock
// reutiliza isComboFullyOutOfStock TAL CUAL (mismo criterio que ya usa el
// storefront, ver combo_stock_status.ts) — sin reimplementar esa regla acá.
function aggregateComboAvailability(sizes: string[], availabilityBySize: Map<string, ComboAvailability>): AggregatedVariantStock {
  const rows = comboSizeKeys(sizes).map((size) => availabilityBySize.get(size))
  const managedRows = rows.filter((row): row is ComboAvailability => row !== undefined && row.available !== null)

  if (managedRows.length === 0) {
    return { on_hand: null, reserved: null, available: null, is_managed: false, is_out_of_stock: false, is_low_stock: false }
  }

  const outOfStock = isComboFullyOutOfStock(sizes, availabilityBySize)

  return {
    on_hand: null,
    reserved: null,
    available: Math.min(...managedRows.map((row) => row.available as number)),
    is_managed: true,
    is_out_of_stock: outOfStock,
    is_low_stock: !outOfStock && managedRows.some((row) => row.is_low_stock),
  }
}

const MAX_PRODUCTS_PER_TYPE = 1000

// Filas de Admin -> Stock (una por CAMISETA, ver getAdminStockProductsPage)
// — reutiliza getAdminTshirtsPage (mismo filtro de búsqueda/género/
// colección/etiqueta que ya usa /admin/camisetas, ver AdminTshirtFilters)
// en vez de reimplementar esas consultas de género/colección/etiqueta acá.
// pageSize generoso (MAX_PRODUCTS_PER_TYPE): a la escala de este catálogo,
// traer todas las camisetas filtradas de una vez y paginar el resultado ya
// unificado (tshirt+cap+combo) en memoria es más simple y confiable que
// intentar paginar en la base de datos una UNIÓN de tres tablas con
// esquemas de filtro distintos — mismo criterio que ya usa
// getFullTshirtOrderIds (reordenar necesita el catálogo completo).
async function buildTshirtStockRows(filters: AdminStockFilters, lowStockThreshold: number): Promise<AdminStockProductRow[]> {
  const { items } = await getAdminTshirtsPage(
    {
      search: filters.search,
      genderIds: filters.genderIds?.length ? filters.genderIds : undefined,
      categoryIds: filters.categoryIds?.length ? filters.categoryIds : undefined,
      tagIds: filters.tagIds?.length ? filters.tagIds : undefined,
      madeToOrder: filters.madeToOrder || undefined,
    },
    { page: 1, pageSize: MAX_PRODUCTS_PER_TYPE }
  )
  if (items.length === 0) return []

  const stockRows = await getAdminVariantStockRowsForProducts('tshirt', items.map((t) => t.id))
  const rowsByProduct = new Map<string, AdminVariantStockRow[]>()
  for (const row of stockRows) rowsByProduct.set(row.product_id, [...(rowsByProduct.get(row.product_id) ?? []), row])

  return items.map((t) => ({
    product_type: 'tshirt',
    product_id: t.id,
    product_name: t.name,
    product_reference: t.reference,
    price: t.price,
    image_url: t.image[0]?.url ?? null,
    ...aggregateVariantStock(rowsByProduct.get(t.id) ?? [], lowStockThreshold),
  }))
}

// Copia exacta de buildTshirtStockRows, para GORRAS (getAdminCapsPage).
async function buildCapStockRows(filters: AdminStockFilters, lowStockThreshold: number): Promise<AdminStockProductRow[]> {
  const { items } = await getAdminCapsPage(
    {
      search: filters.search,
      genderIds: filters.genderIds?.length ? filters.genderIds : undefined,
      categoryIds: filters.categoryIds?.length ? filters.categoryIds : undefined,
      tagIds: filters.tagIds?.length ? filters.tagIds : undefined,
      madeToOrder: filters.madeToOrder || undefined,
    },
    { page: 1, pageSize: MAX_PRODUCTS_PER_TYPE }
  )
  if (items.length === 0) return []

  const stockRows = await getAdminVariantStockRowsForProducts('cap', items.map((c) => c.id))
  const rowsByProduct = new Map<string, AdminVariantStockRow[]>()
  for (const row of stockRows) rowsByProduct.set(row.product_id, [...(rowsByProduct.get(row.product_id) ?? []), row])

  return items.map((c) => ({
    product_type: 'cap',
    product_id: c.id,
    product_name: c.name,
    product_reference: c.reference,
    price: c.price,
    image_url: c.cap_images[0]?.url ?? null,
    ...aggregateVariantStock(rowsByProduct.get(c.id) ?? [], lowStockThreshold),
  }))
}

// Copia del mismo criterio para COMBOS (getAdminCombosPage +
// getComboAvailability, ver aggregateComboAvailability) — a diferencia de
// camisetas/gorras, un Combo no tiene variant_stock propio, así que su
// agregado sale de get_combo_availability en vez de sumar filas.
// `lowStockThreshold` no se recibe: ya viene aplicado dentro de
// get_combo_availability (mismo umbral global, ver esa función SQL).
async function buildComboStockRows(filters: AdminStockFilters): Promise<AdminStockProductRow[]> {
  const { items } = await getAdminCombosPage(
    {
      search: filters.search,
      genderIds: filters.genderIds?.length ? filters.genderIds : undefined,
      categoryIds: filters.categoryIds?.length ? filters.categoryIds : undefined,
      tagIds: filters.tagIds?.length ? filters.tagIds : undefined,
    },
    { page: 1, pageSize: MAX_PRODUCTS_PER_TYPE }
  )
  if (items.length === 0) return []

  const availabilityByCombo = await getComboAvailability(items.map((c) => c.id))

  return items.map((combo) => ({
    product_type: 'combo',
    product_id: combo.id,
    product_name: combo.name,
    product_reference: combo.reference,
    price: combo.price,
    image_url: combo.combo_images[0]?.url ?? null,
    ...aggregateComboAvailability(combo.sizes, availabilityByCombo.get(combo.id) ?? new Map()),
  }))
}

// Mismo criterio/partición exacta que la vieja getAdminStockPage (por
// variante), aplicado ahora a una fila por PRODUCTO — ver
// AdminStockAvailabilityFilter en types/database.ts.
function matchesAvailability(row: AdminStockProductRow, filter: Exclude<AdminStockFilters['availability'], undefined | 'all'>): boolean {
  switch (filter) {
    case 'available':
      return row.is_managed && !row.is_out_of_stock && !row.is_low_stock
    case 'low_stock':
      return row.is_managed && row.is_low_stock
    case 'out_of_stock':
      return row.is_managed && row.is_out_of_stock
    case 'not_managed':
      return !row.is_managed
  }
}

// Listado de Admin -> Stock (ver tarea "Stock por producto"): una fila por
// PRODUCTO (camiseta, gorra o Combo), no por variante — reemplaza a la
// antigua getAdminStockPage (una fila por variante). Búsqueda/género/
// colección/etiqueta se delegan por completo en getAdminTshirtsPage/
// getAdminCapsPage/getAdminCombosPage (cada una ya sabe filtrar su propio
// tipo, ver build*StockRows); acá solo se combinan los tres resultados, se
// aplica el filtro de disponibilidad (que sí necesita el agregado ya
// calculado) y se pagina en memoria. `productType` decide qué tipos
// consultar — 'all' consulta los tres en paralelo.
export async function getAdminStockProductsPage(
  filters: AdminStockFilters,
  params: Partial<AdminStockPageParams> = {}
): Promise<AdminStockProductsPageResult> {
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE

  const wantType = (type: AdminStockProductType) => !filters.productType || filters.productType === 'all' || filters.productType === type

  // "Bajo pedido" solo tiene sentido para camisetas/gorras (los Combos no
  // tienen la propiedad made_to_order), así que con ese filtro activo el
  // listado deja de incluir Combos. "Solo en Sale" SÍ aplica a Combos ahora
  // (getComboIdsOnSale — targets combo_id vigentes), así que ese filtro ya no
  // los excluye (ver AdminStockFilters en types/database.ts).
  const madeToOrderActive = Boolean(filters.madeToOrder)
  const excludeNonTshirtCapTypes = madeToOrderActive

  const lowStockThreshold = await getLowStockThreshold()

  const [tshirtRows, capRows, comboRows] = await Promise.all([
    wantType('tshirt') ? buildTshirtStockRows(filters, lowStockThreshold) : Promise.resolve([]),
    wantType('cap') ? buildCapStockRows(filters, lowStockThreshold) : Promise.resolve([]),
    wantType('combo') && !excludeNonTshirtCapTypes ? buildComboStockRows(filters) : Promise.resolve([]),
  ])

  let items = [...tshirtRows, ...capRows, ...comboRows]

  // "Solo en Sale": reutiliza getTshirtIdsOnSale() / getCapIdsOnSale() /
  // getComboIdsOnSale() (misma lógica de "vigente ahora" del storefront —
  // targets directos, herencia por colección/etiqueta/género para camisetas,
  // y las banderas "aplicar a todas"; Combos: solo targeting directo por
  // combo_id). Con este filtro activo sobreviven camisetas, gorras y combos
  // en promoción vigente.
  if (filters.onlySale) {
    const [tshirtSaleIds, capSaleIds, comboSaleIds] = await Promise.all([
      getTshirtIdsOnSale(),
      getCapIdsOnSale(),
      getComboIdsOnSale(),
    ])
    items = items.filter(
      (row) =>
        (row.product_type === 'tshirt' && tshirtSaleIds.has(row.product_id)) ||
        (row.product_type === 'cap' && capSaleIds.has(row.product_id)) ||
        (row.product_type === 'combo' && comboSaleIds.has(row.product_id))
    )
  }

  if (filters.availability && filters.availability !== 'all') {
    items = items.filter((row) => matchesAvailability(row, filters.availability as Exclude<AdminStockFilters['availability'], undefined | 'all'>))
  }

  items.sort((a, b) => a.product_name.localeCompare(b.product_name))

  const total = items.length
  const from = (page - 1) * pageSize

  return { items: items.slice(from, from + pageSize), total }
}

// Tope de filas para el PDF "Descargar en PDF" de Admin -> Stock. Igual que
// MAX_PRODUCTS_PER_TYPE, es un techo generoso (nunca se espera alcanzarlo a
// la escala real del catálogo), no una paginación real.
const STOCK_EXPORT_MAX_ROWS = 5000

// Una fila EXPORTABLE de Stock: para camiseta/gorra, una fila por variante
// real (color + talla, igual detalle que ProductStockAdjustModal); para
// Combo, una única fila por producto (un Combo no tiene color propio — ver
// 20260829000000_combos.sql — y su disponibilidad ya viene agregada por
// talla en AdminStockProductRow, mismo criterio que ya usa StockTable).
export type AdminStockExportRow = {
  product_type: AdminStockProductType
  product_name: string
  product_reference: string
  price: number
  color: string | null
  size: string | null
  on_hand: number | null
  reserved: number | null
  available: number | null
  is_managed: boolean
  is_out_of_stock: boolean | null
  is_low_stock: boolean | null
}

// TODO el stock que cumple `filters` (no solo una página) — usado
// exclusivamente por la descarga en PDF (ver app/admin/stock/pdf/route.ts).
// Reutiliza getAdminStockProductsPage TAL CUAL (con un pageSize generoso en
// vez de reimplementar el filtrado: esa función ya trae todo en memoria y
// solo recorta al final, ver comentario de MAX_PRODUCTS_PER_TYPE) para
// resolver qué productos entran, y getAdminVariantStockRowsForProducts
// (la MISMA función que ya usa el modal "Actualizar Stock") para bajar al
// detalle de variante de camisetas/gorras — ninguna consulta nueva.
export async function getAllAdminStockRowsForExport(filters: AdminStockFilters): Promise<AdminStockExportRow[]> {
  const { items: products } = await getAdminStockProductsPage(filters, { page: 1, pageSize: STOCK_EXPORT_MAX_ROWS })

  const tshirtIds = products.filter((p) => p.product_type === 'tshirt').map((p) => p.product_id)
  const capIds = products.filter((p) => p.product_type === 'cap').map((p) => p.product_id)
  const comboRows = products.filter((p) => p.product_type === 'combo')

  const [tshirtVariants, capVariants] = await Promise.all([
    getAdminVariantStockRowsForProducts('tshirt', tshirtIds),
    getAdminVariantStockRowsForProducts('cap', capIds),
  ])

  const priceByProductId = new Map(products.map((p) => [p.product_id, p.price]))

  const variantRows: AdminStockExportRow[] = [...tshirtVariants, ...capVariants].map((v) => ({
    product_type: v.product_type,
    product_name: v.product_name,
    product_reference: v.product_reference,
    price: priceByProductId.get(v.product_id) ?? 0,
    color: v.color,
    size: String(v.size),
    on_hand: v.on_hand,
    reserved: v.reserved,
    available: v.available,
    is_managed: v.is_managed,
    is_out_of_stock: v.is_out_of_stock,
    is_low_stock: v.is_low_stock,
  }))

  const comboExportRows: AdminStockExportRow[] = comboRows.map((c) => ({
    product_type: 'combo',
    product_name: c.product_name,
    product_reference: c.product_reference,
    price: c.price,
    color: null,
    size: null,
    on_hand: c.on_hand,
    reserved: c.reserved,
    available: c.available,
    is_managed: c.is_managed,
    is_out_of_stock: c.is_out_of_stock,
    is_low_stock: c.is_low_stock,
  }))

  return [...variantRows, ...comboExportRows].sort(
    (a, b) =>
      a.product_name.localeCompare(b.product_name) ||
      (a.color ?? '').localeCompare(b.color ?? '') ||
      (a.size ?? '').localeCompare(b.size ?? '')
  )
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
// vista admin_variant_stock que ya usa Admin -> Stock/getVariantStockMap —
// no es una fuente de verdad nueva, solo otra proyección de sus filas.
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
// "Combos Armables" (ver lib/combos/combo_draft_availability.ts) sin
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

// Historial de movimientos de TODAS las variantes de un producto — el modal
// "Actualizar Stock" ahora es por producto, no por variante (ver tarea
// "Stock por producto"), así que su historial también debe serlo. Una sola
// consulta a inventory_movements con `.in('variant_id', ...)` (en vez de una
// por variante, ver getVariantInventoryMovements) trae directamente los
// últimos MOVEMENTS_LIMIT movimientos de TODAS las variantes del producto ya
// ordenados — mismo resultado que combinar el top-50 de cada variante y
// recortar a 50, sin el round-trip extra por variante.
export async function getProductInventoryMovements(productType: StockProductType, productId: string): Promise<InventoryMovement[]> {
  const rows = await getAdminVariantStockRowsForProducts(productType, productId ? [productId] : [])
  if (rows.length === 0) return []

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('inventory_movements')
    .select('*')
    .eq('product_type', productType)
    .in('variant_id', rows.map((row) => row.variant_id))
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
