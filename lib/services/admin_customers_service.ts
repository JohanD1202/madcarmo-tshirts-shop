import { createAdminClient } from '@/lib/supabase/admin'
import { handleError } from '@/lib/errors/app_error'
import type { AdminCustomerListItem } from '@/types/database'
import { type CustomerFilterKey, isImplementedCustomerFilter } from '@/lib/constants/customer_filters'

// admin_list_customers (ver 20260921000000 + 20260922000000_admin_customers_role_management.sql):
// RPC SECURITY DEFINER que arma el listado de Admin -> Clientes como la
// UNION deduplicada de una o varias categorías inclusivas elegidas por
// checkbox. La fuente de los usuarios autenticados es auth.users (el correo
// no vive en profiles y no es accesible vía PostgREST ni con la
// service_role key), unida a profiles por id; los suscriptores confirmados
// SIN cuenta salen directamente de newsletter_subscribers. EXECUTE está
// restringido a service_role, así que solo se puede llamar con
// createAdminClient() desde código de servidor — nunca desde un componente
// 'use client'. La autorización de quién puede LLEGAR a esta consulta (el
// admin logueado) la resuelve proxy.ts (middleware de /admin/*), igual que
// el resto de páginas de solo lectura del panel.
//
// De las 6 categorías de la UI, 4 tienen lógica real
// (IMPLEMENTED_CUSTOMER_FILTER_KEYS): auth_and_newsletter, authenticated,
// newsletter y admins (profiles.role = 'admin'). Las otras 2
// (purchased_no_account, abandoned_cart) todavía no se implementan: no se
// les pasa parámetro a la RPC y este servicio nunca llama a la base por
// ellas — se reportan como "pendientes" para que la UI muestre el aviso.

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
  // Categorías seleccionadas que todavía NO tienen lógica implementada
  // (purchased_no_account / abandoned_cart). La UI las usa para avisar que
  // ese filtro está pendiente.
  pendingFilters: CustomerFilterKey[]
  // true cuando NINGUNA categoría implementada quedó seleccionada -> no se
  // ejecutó ninguna consulta (o porque no se seleccionó nada, o porque solo
  // se seleccionaron categorías pendientes).
  noQueryRun: boolean
}

type AdminListCustomersRow = AdminCustomerListItem & { total_count: number }

function splitFilters(filters: CustomerFilterKey[]) {
  const unique = Array.from(new Set(filters))
  return {
    implemented: unique.filter(isImplementedCustomerFilter),
    pending: unique.filter((key) => !isImplementedCustomerFilter(key)),
  }
}

export async function getAdminCustomersPage(
  { search, filters }: AdminCustomersFilters,
  { page, pageSize }: AdminCustomersPageParams
): Promise<AdminCustomersPageResult> {
  const { implemented, pending } = splitFilters(filters)

  // Sin ninguna categoría implementada seleccionada no hay nada que
  // consultar: se devuelve vacío sin tocar la base. Cubre tanto "no
  // seleccionó nada" como "seleccionó solo Carrito abandonado / Finalizaron
  // compra" (que todavía no ejecutan lógica).
  if (implemented.length === 0) {
    return { items: [], total: 0, pendingFilters: pending, noQueryRun: true }
  }

  const included = new Set(implemented)
  const admin = createAdminClient()

  const { data, error } = await admin.rpc('admin_list_customers', {
    p_search: search?.trim() || null,
    p_include_auth_newsletter: included.has('auth_and_newsletter'),
    p_include_authenticated: included.has('authenticated'),
    p_include_newsletter: included.has('newsletter'),
    p_include_admins: included.has('admins'),
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
  })

  handleError(error)

  const rows = (data ?? []) as AdminListCustomersRow[]

  return {
    // total_count viene repetido en cada fila (count(*) OVER() — ver la
    // migración); se descarta acá para que AdminCustomerListItem no cargue
    // un campo que no le pertenece al resto de la app.
    items: rows.map((row) => ({
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      newsletter_subscribed: row.newsletter_subscribed,
    })),
    // Página vacía (0 filas) nunca trae total_count -> 0 clientes en total.
    total: rows[0]?.total_count ?? 0,
    pendingFilters: pending,
    noQueryRun: false,
  }
}
