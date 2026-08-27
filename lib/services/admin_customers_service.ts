import { createAdminClient } from '@/lib/supabase/admin'
import { handleError } from '@/lib/errors/app_error'
import type { AdminCustomerListItem } from '@/types/database'

// admin_list_customers (ver 20260920000000_admin_list_customers.sql): RPC
// SECURITY DEFINER que junta profiles + auth.users (el correo no vive en
// profiles y no es accesible vía PostgREST, ni siquiera con la
// service_role key, salvo dentro de una función así — mismo patrón que
// get_admin_emails) + newsletter_subscribers (para newsletter_subscribed).
// EXECUTE está restringido a service_role, así que esta consulta SOLO
// puede hacerse con createAdminClient() — nunca con el cliente de sesión
// normal, y nunca desde un componente 'use client'. La autorización de
// quién puede LLEGAR a llamar a esta función server-side (el admin
// logueado) la resuelve proxy.ts (middleware de /admin/*), igual que el
// resto de páginas de solo lectura del panel (ver app/admin/pedidos/page.tsx,
// que tampoco repite requireAdmin() para su propio listado).

export type AdminCustomersFilters = {
  search?: string
  newsletterOnly?: boolean
}

export type AdminCustomersPageParams = {
  page: number
  pageSize: number
}

export type AdminCustomersPageResult = {
  items: AdminCustomerListItem[]
  total: number
}

type AdminListCustomersRow = AdminCustomerListItem & { total_count: number }

export async function getAdminCustomersPage(
  filters: AdminCustomersFilters,
  { page, pageSize }: AdminCustomersPageParams
): Promise<AdminCustomersPageResult> {
  const admin = createAdminClient()

  const { data, error } = await admin.rpc('admin_list_customers', {
    p_search: filters.search?.trim() || null,
    p_newsletter_only: filters.newsletterOnly ?? false,
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
  })

  handleError(error)

  const rows = (data ?? []) as AdminListCustomersRow[]

  return {
    // total_count viene repetido en cada fila (count(*) OVER() — ver la
    // migración); se descarta acá para que AdminCustomerListItem no cargue
    // un campo que no le pertenece al resto de la app (OrdersTable, etc.).
    items: rows.map((row) => ({
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      newsletter_subscribed: row.newsletter_subscribed,
    })),
    // Página vacía (0 filas) nunca trae total_count -> 0 clientes en total.
    total: rows[0]?.total_count ?? 0,
  }
}
