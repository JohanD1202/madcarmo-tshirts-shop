import { createAdminClient } from '@/lib/supabase/admin'
import { handleError } from '@/lib/errors/app_error'
import type { AdminCustomerListItem } from '@/types/database'
import {
  type CustomerFilterKey,
  normalizeCustomerFilters,
  SHOW_ALL_FILTER_KEY,
} from '@/lib/constants/customer_filters'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'

// admin_list_customers (ver 20260921000000 + 20260922000000 +
// 20260923000000_admin_customers_purchased_abandoned_showall.sql): RPC
// SECURITY DEFINER que arma el listado de Admin -> Clientes como la UNION
// deduplicada de las categorías elegidas por checkbox. La fuente de los
// autenticados es auth.users ⋈ profiles (el correo no vive en profiles ni
// es accesible vía PostgREST); los suscriptores sin cuenta salen de
// newsletter_subscribers; los compradores invitados de orders; los
// carritos abandonados de payment_attempts. EXECUTE está restringido a
// service_role -> solo se llama con createAdminClient() desde el servidor,
// nunca desde 'use client'. La autorización de quién LLEGA a la consulta la
// resuelve proxy.ts (middleware /admin/*).
//
// "Mostrar Todos" (show_all) es excluyente: normalizeCustomerFilters() lo
// colapsa a ['show_all'] si viene junto a otras categorías, y acá se
// traduce a p_include_all (rama propia de la RPC — no es "prender A..F").
// El universo de p_include_all incluye TODO contacto: usuarios de Auth
// (cualquier rol), compradores invitados, suscriptores del Newsletter en
// CUALQUIER estado (pending/confirmed/unsubscribed) y toda identidad con un
// carrito no convertido (activo o abandonado) — ver la migración
// 20260923000000 para el detalle de cada fuente y la deduplicación.

export type AdminCustomersFilters = {
  search?: string
  // Categorías seleccionadas en los checkboxes (al menos 1 esperada).
  filters: CustomerFilterKey[]
}

export type AdminCustomersPageParams = {
  page: number
  pageSize: number
}

export type AdminCustomersPageResult = {
  items: AdminCustomerListItem[]
  total: number
  // Se conserva por compatibilidad con page.tsx: ya no hay categorías sin
  // implementar, así que siempre es [].
  pendingFilters: CustomerFilterKey[]
  // true solo cuando NO se seleccionó ninguna categoría -> no se consulta.
  noQueryRun: boolean
}

type AdminListCustomersRow = AdminCustomerListItem & { total_count: number }

// Tope de seguridad para la exportación a PDF: evita que un filtro enorme
// intente paginar indefinidamente. 20 000 clientes ya son ~600 páginas de
// PDF; si alguna vez se supera, se documenta en la respuesta.
const EXPORT_MAX_ROWS = 20_000
const EXPORT_PAGE_SIZE = 1_000

// Traduce el conjunto (ya normalizado) de categorías a los parámetros
// booleanos de la RPC. show_all -> p_include_all y nada más.
function buildRpcFilterParams(filters: CustomerFilterKey[]) {
  const included = new Set(normalizeCustomerFilters(filters))
  const showAll = included.has(SHOW_ALL_FILTER_KEY)

  return {
    p_include_all: showAll,
    p_include_auth_newsletter: !showAll && included.has('auth_and_newsletter'),
    p_include_authenticated: !showAll && included.has('authenticated'),
    p_include_newsletter: !showAll && included.has('newsletter'),
    p_include_admins: !showAll && included.has('admins'),
    p_include_purchased_no_account: !showAll && included.has('purchased_no_account'),
    p_include_abandoned_cart: !showAll && included.has('abandoned_cart'),
    p_abandoned_after_hours: ABANDONED_CART_STALE_AFTER_HOURS,
  }
}

function hasAnyCategory(params: ReturnType<typeof buildRpcFilterParams>): boolean {
  return (
    params.p_include_all ||
    params.p_include_auth_newsletter ||
    params.p_include_authenticated ||
    params.p_include_newsletter ||
    params.p_include_admins ||
    params.p_include_purchased_no_account ||
    params.p_include_abandoned_cart
  )
}

function mapRow(row: AdminListCustomersRow): AdminCustomerListItem {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    newsletter_subscribed: row.newsletter_subscribed,
  }
}

export async function getAdminCustomersPage(
  { search, filters }: AdminCustomersFilters,
  { page, pageSize }: AdminCustomersPageParams
): Promise<AdminCustomersPageResult> {
  const filterParams = buildRpcFilterParams(filters)

  if (!hasAnyCategory(filterParams)) {
    return { items: [], total: 0, pendingFilters: [], noQueryRun: true }
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('admin_list_customers', {
    ...filterParams,
    p_search: search?.trim() || null,
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
  })

  handleError(error)

  const rows = (data ?? []) as AdminListCustomersRow[]

  return {
    items: rows.map(mapRow),
    total: rows[0]?.total_count ?? 0,
    pendingFilters: [],
    noQueryRun: false,
  }
}

export type AdminCustomersExportResult = {
  items: AdminCustomerListItem[]
  total: number
  // true si se alcanzó EXPORT_MAX_ROWS y quedaron clientes fuera del PDF.
  truncated: boolean
}

// Trae TODOS los clientes que cumplen el filtro/búsqueda actuales
// (deduplicados por la RPC), paginando server-side de a EXPORT_PAGE_SIZE —
// nunca en el navegador. Lo usa la ruta /admin/clientes/pdf.
export async function getAllAdminCustomersForExport(
  { search, filters }: AdminCustomersFilters
): Promise<AdminCustomersExportResult> {
  const filterParams = buildRpcFilterParams(filters)

  if (!hasAnyCategory(filterParams)) {
    return { items: [], total: 0, truncated: false }
  }

  const admin = createAdminClient()
  const trimmedSearch = search?.trim() || null
  const items: AdminCustomerListItem[] = []
  let total = 0
  let offset = 0

  while (offset < EXPORT_MAX_ROWS) {
    const { data, error } = await admin.rpc('admin_list_customers', {
      ...filterParams,
      p_search: trimmedSearch,
      p_limit: EXPORT_PAGE_SIZE,
      p_offset: offset,
    })
    handleError(error)

    const rows = (data ?? []) as AdminListCustomersRow[]
    if (rows.length === 0) break

    total = rows[0]?.total_count ?? total
    for (const row of rows) items.push(mapRow(row))

    if (rows.length < EXPORT_PAGE_SIZE) break
    offset += EXPORT_PAGE_SIZE
  }

  return { items, total, truncated: items.length < total }
}
