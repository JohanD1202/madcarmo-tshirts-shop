// Filtros de Admin -> Clientes (checkboxes). El listado ya no sale de un
// solo criterio ("suscritos al Newsletter, sí/no") sino de la UNION de una
// o varias categorías inclusivas — ver la RPC admin_list_customers
// (20260921000000 + 20260922000000_admin_customers_role_management.sql).
//
// De las 6 categorías, hoy 4 tienen lógica real de consulta:
//   - auth_and_newsletter -> usuario en Supabase Auth + profile + suscripción confirmada
//   - authenticated        -> cualquier usuario de Supabase Auth + su profile
//   - newsletter           -> newsletter_subscribers.status = 'confirmed'
//                             (incluye suscriptores SIN cuenta/profile)
//   - admins               -> profiles.role = 'admin' (aparecen estén o no
//                             suscritos al Newsletter)
//
// Las otras 2 (purchased_no_account, abandoned_cart) quedan como checkbox
// seleccionable pero SIN consulta: se dejan preparadas para una
// implementación futura (requieren tocar orders/cart, fuera de alcance hoy).

export const CUSTOMER_FILTER_KEYS = [
  'auth_and_newsletter',
  'authenticated',
  'newsletter',
  'purchased_no_account',
  'abandoned_cart',
  'admins',
] as const

export type CustomerFilterKey = (typeof CUSTOMER_FILTER_KEYS)[number]

// Categorías con lógica de consulta real hoy.
export const IMPLEMENTED_CUSTOMER_FILTER_KEYS = [
  'auth_and_newsletter',
  'authenticated',
  'newsletter',
  'admins',
] as const satisfies readonly CustomerFilterKey[]

// Categorías preparadas pero todavía sin lógica (no ejecutan ninguna
// consulta — ver page.tsx / admin_customers_service.ts).
export const PENDING_CUSTOMER_FILTER_KEYS = [
  'purchased_no_account',
  'abandoned_cart',
] as const satisfies readonly CustomerFilterKey[]

export const CUSTOMER_FILTER_LABELS: Record<CustomerFilterKey, string> = {
  auth_and_newsletter: 'Autenticados y suscritos al Newsletter',
  authenticated: 'Solo autenticados',
  newsletter: 'Solo suscritos al Newsletter',
  purchased_no_account: 'Finalizaron compra, pero no son autenticados ni suscritos al Newsletter',
  abandoned_cart: 'Carrito abandonado',
  admins: 'Solo Admins',
}

export function isCustomerFilterKey(value: string): value is CustomerFilterKey {
  return (CUSTOMER_FILTER_KEYS as readonly string[]).includes(value)
}

export function isImplementedCustomerFilter(key: CustomerFilterKey): boolean {
  return (IMPLEMENTED_CUSTOMER_FILTER_KEYS as readonly string[]).includes(key)
}

// Serialización estable para la URL (?f=authenticated,newsletter) — orden
// canónico según CUSTOMER_FILTER_KEYS para que el mismo conjunto de
// checkboxes produzca siempre la misma query string (cacheable, sin
// duplicar entradas de historial).
export function serializeCustomerFilters(keys: Iterable<CustomerFilterKey>): string {
  const set = new Set(keys)
  return CUSTOMER_FILTER_KEYS.filter((key) => set.has(key)).join(',')
}

export function parseCustomerFilters(raw: string | null | undefined): CustomerFilterKey[] {
  if (!raw) return []
  const set = new Set(raw.split(',').map((part) => part.trim()).filter(isCustomerFilterKey))
  return CUSTOMER_FILTER_KEYS.filter((key) => set.has(key))
}
