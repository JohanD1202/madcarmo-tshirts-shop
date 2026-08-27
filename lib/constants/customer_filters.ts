// Filtros de Admin -> Clientes (checkboxes). El listado es la UNION
// deduplicada de una o varias categorías inclusivas elegidas por checkbox
// — ver la RPC admin_list_customers (20260921000000 + 20260922000000 +
// 20260923000000_admin_customers_purchased_abandoned_showall.sql).
//
// Las 6 categorías combinables, y su fuente:
//   - auth_and_newsletter  -> auth.users ⋈ profiles + suscripción confirmada
//   - authenticated         -> cualquier auth.users ⋈ profiles
//   - newsletter            -> newsletter_subscribers.status = 'confirmed'
//                              (incluye suscriptores SIN cuenta)
//   - purchased_no_account  -> orders (status <> 'cancelled') de invitados
//                              cuyo email NO es de un auth.user NI de un
//                              suscriptor confirmado
//   - abandoned_cart        -> payment_attempts sin order_id, viejos, de una
//                              identidad que nunca compró (ver
//                              lib/constants/abandoned_cart.ts)
//   - admins                -> profiles.role = 'admin'
//
// Y una categoría NO combinable:
//   - show_all ("Mostrar Todos") -> el universo completo: UNION de TODAS las
//     fuentes anteriores SIN ninguna exclusión por rol / por "no
//     autenticado" / por "no suscrito". No es "activar las otras 6": la RPC
//     tiene una rama propia (p_include_all) sobre las fuentes crudas, para
//     que agregar una categoría futura no cambie qué significa "todos".

export const CUSTOMER_FILTER_KEYS = [
  'auth_and_newsletter',
  'authenticated',
  'newsletter',
  'purchased_no_account',
  'abandoned_cart',
  'admins',
  'show_all',
] as const

export type CustomerFilterKey = (typeof CUSTOMER_FILTER_KEYS)[number]

// La categoría exclusiva: si está seleccionada, ninguna otra puede estarlo.
export const SHOW_ALL_FILTER_KEY = 'show_all' as const satisfies CustomerFilterKey

// Categorías que se pueden combinar entre sí (todas menos show_all).
export const COMBINABLE_CUSTOMER_FILTER_KEYS: CustomerFilterKey[] = CUSTOMER_FILTER_KEYS.filter(
  (key) => key !== SHOW_ALL_FILTER_KEY,
)

// Todas las categorías tienen lógica de consulta real (ya no hay
// placeholders). Se mantiene el nombre/estructura por compatibilidad con
// page.tsx / admin_customers_service.ts.
export const IMPLEMENTED_CUSTOMER_FILTER_KEYS: CustomerFilterKey[] = [...CUSTOMER_FILTER_KEYS]

// Ya no queda ninguna categoría sin implementar.
export const PENDING_CUSTOMER_FILTER_KEYS: readonly CustomerFilterKey[] = []

export const CUSTOMER_FILTER_LABELS: Record<CustomerFilterKey, string> = {
  auth_and_newsletter: 'Autenticados y suscritos al Newsletter',
  authenticated: 'Solo autenticados',
  newsletter: 'Solo suscritos al Newsletter',
  purchased_no_account: 'Finalizaron compra, pero no son autenticados ni suscritos al Newsletter',
  abandoned_cart: 'Carrito abandonado',
  admins: 'Solo Admins',
  show_all: 'Mostrar Todos',
}

export function isCustomerFilterKey(value: string): value is CustomerFilterKey {
  return (CUSTOMER_FILTER_KEYS as readonly string[]).includes(value)
}

export function isImplementedCustomerFilter(key: CustomerFilterKey): boolean {
  return (IMPLEMENTED_CUSTOMER_FILTER_KEYS as readonly string[]).includes(key)
}

// Invariante de "Mostrar Todos": es excluyente. Si aparece junto a
// cualquier otra categoría, gana y las demás se descartan. Esta función es
// la ÚNICA fuente de verdad de esa regla — la usan el formulario (no confía
// solo en el comportamiento visual del checkbox), la página (al leer la
// URL) y el servicio (antes de llamar a la RPC).
export function normalizeCustomerFilters(keys: Iterable<CustomerFilterKey>): CustomerFilterKey[] {
  const set = new Set<CustomerFilterKey>(keys)
  if (set.has(SHOW_ALL_FILTER_KEY)) return [SHOW_ALL_FILTER_KEY]
  return CUSTOMER_FILTER_KEYS.filter((key) => set.has(key))
}

// Serialización estable para la URL (?f=authenticated,newsletter) — orden
// canónico según CUSTOMER_FILTER_KEYS para que el mismo conjunto de
// checkboxes produzca siempre la misma query string. Aplica la invariante
// de show_all antes de serializar.
export function serializeCustomerFilters(keys: Iterable<CustomerFilterKey>): string {
  return normalizeCustomerFilters(keys).join(',')
}

export function parseCustomerFilters(raw: string | null | undefined): CustomerFilterKey[] {
  if (!raw) return []
  const set = new Set(raw.split(',').map((part) => part.trim()).filter(isCustomerFilterKey))
  return normalizeCustomerFilters(set)
}
