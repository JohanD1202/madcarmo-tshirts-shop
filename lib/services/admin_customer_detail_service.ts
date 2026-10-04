import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth/require_admin'
import { quoteOrFilterValue } from '@/lib/utils/search_filter'
import { handleError } from '@/lib/errors/app_error'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'
import { isUserRole, type UserRole } from '@/lib/constants/user_roles'
import { enrichCartLines, type ServerCartLine } from '@/lib/cart/cart_enrichment'
import { computeCartTotals } from '@/lib/cart/cart_utils'
import type { CartItem, CartTotals } from '@/types/cart'
import type { MyOrderWithItems, MyOrderItem, WompiCheckoutPayload } from '@/types/database'

// Perfil individual de Admin -> Clientes (/admin/clientes/[id]).
//
// La `id` de una fila del listado (admin_list_customers) es el UUID del
// usuario de Auth cuando la persona tiene cuenta, o el email normalizado
// cuando es solo un contacto (suscriptor del Newsletter, comprador
// invitado, carrito). Este servicio resuelve ambos casos SIN reimplementar
// la deduplicación de la RPC: para una cuenta lee auth.users + profiles +
// newsletter_subscribers; para un contacto arma la mejor identidad posible
// desde newsletter_subscribers / orders / payment_attempts.
//
// Todo con createAdminClient() (service_role): auth.users y payment_attempts
// no son accesibles de otra forma. La autorización de quién LLEGA acá la
// resuelve proxy.ts (middleware /admin/*), igual que el resto del panel de
// solo lectura.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type AdminCustomerIdentity = {
  // 'account' = usuario de auth.users; 'contact' = solo email (sin cuenta).
  kind: 'account' | 'contact'
  // El id tal cual viene del listado (UUID o email) — para enlaces/acciones.
  id: string
  profileId: string | null
  email: string | null
  fullName: string | null
  phone: string | null
  role: UserRole | null
  newsletterSubscribed: boolean
  createdAt: string | null
}

type ProfileRow = {
  first_name: string | null
  second_name: string | null
  last_name: string | null
  second_last_name: string | null
  phone: string | null
  role: string | null
}

function composeName(p: Partial<ProfileRow> | null): string | null {
  if (!p) return null
  const joined = [p.first_name, p.second_name, p.last_name, p.second_last_name]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ')
  return joined || null
}

async function isNewsletterConfirmed(admin: ReturnType<typeof createAdminClient>, opts: { profileId?: string | null; email?: string | null }): Promise<boolean> {
  const ors: string[] = []
  if (opts.profileId) ors.push(`profile_id.eq.${opts.profileId}`)
  if (opts.email) ors.push(`email.ilike.${quoteOrFilterValue(opts.email)}`)
  if (ors.length === 0) return false

  const { data, error } = await admin
    .from('newsletter_subscribers')
    .select('id')
    .eq('status', 'confirmed')
    .or(ors.join(','))
    .limit(1)

  handleError(error)
  return (data ?? []).length > 0
}

export async function getAdminCustomerDetail(rawId: string): Promise<AdminCustomerIdentity | null> {
  const admin = createAdminClient()
  const id = rawId.trim()
  if (!id) return null

  // ---- Cuenta (UUID) ----
  if (UUID_RE.test(id)) {
    const { data: userData, error: userError } = await admin.auth.admin.getUserById(id)
    if (userError || !userData?.user) return null
    const user = userData.user

    const { data: profileRows, error: profileError } = await admin
      .from('profiles')
      .select('first_name, second_name, last_name, second_last_name, phone, role')
      .eq('id', id)
      .maybeSingle()
    handleError(profileError)
    const profile = (profileRows ?? null) as ProfileRow | null

    const email = user.email ?? null
    const newsletterSubscribed = await isNewsletterConfirmed(admin, { profileId: id, email })

    return {
      kind: 'account',
      id,
      profileId: id,
      email,
      fullName: composeName(profile),
      phone: profile?.phone ?? user.phone ?? null,
      role: isUserRole(profile?.role) ? profile!.role : null,
      newsletterSubscribed,
      createdAt: user.created_at ?? null,
    }
  }

  // ---- Contacto sin cuenta (email) ----
  const emailKey = id.toLowerCase()

  const [nlRes, orderRes, attemptRes] = await Promise.all([
    admin
      .from('newsletter_subscribers')
      .select('email, name, status, subscribed_at')
      .ilike('email', emailKey)
      .order('subscribed_at', { ascending: false })
      .limit(1),
    admin
      .from('orders')
      .select('customer_email, customer_name, customer_phone, created_at')
      .ilike('customer_email', emailKey)
      .order('created_at', { ascending: false })
      .limit(1),
    admin
      .from('payment_attempts')
      .select('checkout_payload, created_at')
      .ilike('checkout_payload->>customer_email', emailKey)
      .order('created_at', { ascending: false })
      .limit(1),
  ])
  handleError(nlRes.error)
  handleError(orderRes.error)
  handleError(attemptRes.error)

  const nl = nlRes.data?.[0] as { email: string; name: string | null; status: string; subscribed_at: string } | undefined
  const order = orderRes.data?.[0] as { customer_email: string; customer_name: string | null; customer_phone: string | null; created_at: string } | undefined
  const attemptPayload = (attemptRes.data?.[0]?.checkout_payload ?? null) as WompiCheckoutPayload | null

  // Nada en ninguna fuente -> ese contacto no existe.
  if (!nl && !order && !attemptPayload) return null

  const displayEmail = nl?.email ?? order?.customer_email ?? attemptPayload?.customer_email ?? id
  const fullName =
    (nl?.name?.trim() || null) ??
    (order?.customer_name?.trim() || null) ??
    (attemptPayload?.customer_name?.trim() || null)
  const phone =
    (order?.customer_phone?.trim() || null) ??
    (attemptPayload?.customer_phone?.trim() || null)
  const createdAt = nl?.subscribed_at ?? order?.created_at ?? attemptRes.data?.[0]?.created_at ?? null

  return {
    kind: 'contact',
    id,
    profileId: null,
    email: displayEmail,
    fullName,
    phone,
    role: null,
    newsletterSubscribed: nl?.status === 'confirmed',
    createdAt,
  }
}

const ORDER_ITEM_COLUMNS = 'id, order_id, product_name, color, size, image_url, quantity, unit_price'

// Historial de compras del cliente: mismos campos que /mi-cuenta/pedidos
// (MyOrderWithItems) para poder reutilizar OrdersSection. Une por
// profile_id (cuenta) y/o por customer_email (compras como invitado con ese
// mismo correo). Cliente service_role: la policy "admin sees orders" ya
// deja ver cualquier pedido, pero payment_attempts/checkout no, y este
// servicio comparte cliente con getAdminCustomerAbandonedCarts.
export async function getAdminCustomerOrders(opts: {
  profileId: string | null
  email: string | null
}): Promise<MyOrderWithItems[]> {
  if (!opts.profileId && !opts.email) return []
  const admin = createAdminClient()

  // Filtro por identidad: .eq/.ilike directo cuando solo hay una vía (el
  // caso normal: cuenta = profile_id, contacto = email); .or() solo cuando
  // hay ambas (una cuenta que además compró como invitado con ese correo).
  let query = admin.from('orders').select('id, reference, created_at, status, total')
  if (opts.profileId && opts.email) {
    query = query.or(`profile_id.eq.${opts.profileId},customer_email.ilike.${quoteOrFilterValue(opts.email)}`)
  } else if (opts.profileId) {
    query = query.eq('profile_id', opts.profileId)
  } else {
    query = query.ilike('customer_email', opts.email!)
  }

  const { data: orderRows, error } = await query.order('created_at', { ascending: false })
  handleError(error)

  const orders = (orderRows ?? []) as MyOrderWithItems[]
  if (orders.length === 0) return []

  const { data: itemRows, error: itemsError } = await admin
    .from('order_items')
    .select(ORDER_ITEM_COLUMNS)
    .in('order_id', orders.map((o) => o.id))
  handleError(itemsError)

  const itemsByOrder = new Map<string, MyOrderItem[]>()
  for (const row of (itemRows ?? []) as (MyOrderItem & { order_id: string })[]) {
    const { order_id, ...item } = row
    const list = itemsByOrder.get(order_id) ?? []
    list.push(item)
    itemsByOrder.set(order_id, list)
  }

  return orders.map((o) => ({ ...o, items: itemsByOrder.get(o.id) ?? [] }))
}

export type AdminCustomerAbandonedCartItem = {
  name: string
  color: string
  size: string
  quantity: number
  unitPrice: number
  imageUrl: string
}

export type AdminCustomerAbandonedCart = {
  paymentAttemptId: string
  createdAt: string
  updatedAt: string
  // payment_attempts.status (pending/declined/voided/error/...). NUNCA
  // 'approved'/'stock_conflict': esos ya no son un carrito abandonado.
  status: string
  // updated_at más viejo que la ventana única (ABANDONED_CART_STALE_AFTER_HOURS).
  isStale: boolean
  items: AdminCustomerAbandonedCartItem[]
  total: number
  // Enviado a MailerLite (mailerlite_abandoned_cart_events.sent_at poblado).
  sentToMailerLite: boolean
  mailerliteSentAt: string | null
  // Un token de recuperación de este intento fue usado (checkout_recovery_tokens.used_at).
  recovered: boolean
}

// Carritos abandonados del cliente. MISMA definición que la RPC
// list_abandoned_cart_attempts_for_mailerlite y lib/constants/abandoned_cart.ts
// (payment_attempts con order_id IS NULL y status NOT IN
// ('approved','stock_conflict')); acá se muestran TODOS los no convertidos
// de esta identidad y se marca `isStale` = ya pasó la ventana. No se
// duplica ni se redefine la detección: se reutiliza la misma constante.
export async function getAdminCustomerAbandonedCarts(opts: {
  profileId: string | null
  email: string | null
}): Promise<AdminCustomerAbandonedCart[]> {
  if (!opts.profileId && !opts.email) return []
  const admin = createAdminClient()

  let query = admin
    .from('payment_attempts')
    .select('id, created_at, updated_at, status, checkout_payload')
    .is('order_id', null)
    .not('status', 'in', '("approved","stock_conflict")')
  if (opts.profileId && opts.email) {
    query = query.or(`profile_id.eq.${opts.profileId},checkout_payload->>customer_email.ilike.${quoteOrFilterValue(opts.email)}`)
  } else if (opts.profileId) {
    query = query.eq('profile_id', opts.profileId)
  } else {
    query = query.ilike('checkout_payload->>customer_email', opts.email!)
  }

  const { data: attemptRows, error } = await query.order('updated_at', { ascending: false })
  handleError(error)

  const attempts = (attemptRows ?? []) as {
    id: string
    created_at: string
    updated_at: string
    status: string
    checkout_payload: WompiCheckoutPayload | null
  }[]
  if (attempts.length === 0) return []

  const ids = attempts.map((a) => a.id)
  const [eventsRes, tokensRes] = await Promise.all([
    admin.from('mailerlite_abandoned_cart_events').select('payment_attempt_id, sent_at').in('payment_attempt_id', ids),
    admin.from('checkout_recovery_tokens').select('payment_attempt_id, used_at').in('payment_attempt_id', ids),
  ])
  handleError(eventsRes.error)
  handleError(tokensRes.error)

  const sentByAttempt = new Map<string, string | null>()
  for (const row of (eventsRes.data ?? []) as { payment_attempt_id: string; sent_at: string | null }[]) {
    sentByAttempt.set(row.payment_attempt_id, row.sent_at)
  }
  const recoveredAttempts = new Set<string>()
  for (const row of (tokensRes.data ?? []) as { payment_attempt_id: string; used_at: string | null }[]) {
    if (row.used_at) recoveredAttempts.add(row.payment_attempt_id)
  }

  const staleBefore = Date.now() - ABANDONED_CART_STALE_AFTER_HOURS * 3_600_000

  return attempts.map((a) => {
    const payload = a.checkout_payload
    const items = Array.isArray(payload?.items) ? payload.items : []
    return {
      paymentAttemptId: a.id,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
      status: a.status,
      isStale: new Date(a.updated_at).getTime() < staleBefore,
      total: payload?.total ?? 0,
      items: items.map((it) => ({
        name: it.product_name,
        color: it.color ?? '',
        size: (it.size ?? '').toString(),
        quantity: it.quantity,
        unitPrice: it.unit_price,
        imageUrl: it.image_url,
      })),
      sentToMailerLite: sentByAttempt.has(a.id) && sentByAttempt.get(a.id) != null,
      mailerliteSentAt: sentByAttempt.get(a.id) ?? null,
      recovered: recoveredAttempts.has(a.id),
    }
  })
}

export type AdminCustomerCurrentCart = {
  // carts.last_activity_at — última modificación REAL de las líneas (no
  // updated_at, que cambia con cualquier UPDATE de la fila).
  lastActivityAt: string
  // Líneas ya enriquecidas con precio/nombre/imagen/stock ACTUALES del
  // catálogo (enrichCartLines, la misma capa que hidrata /carrito).
  items: CartItem[]
  totals: CartTotals
  // Líneas de cart_items que enrichCartLines descartó porque su producto o
  // variante ya no existe.
  unavailableCount: number
}

// Carrito actual (status = 'active') de una cuenta. Como máximo uno por
// profile_id (índice único parcial carts_one_active_per_profile). null = no
// hay carrito activo; un carrito activo vacío devuelve items = [] (caso
// normal tras vaciarlo o tras salir a pagar: cart_clear conserva la fila).
//
// A diferencia del resto de este servicio NO usa service_role: carts /
// cart_items tienen RLS con SELECT solo para admin (is_admin()), así que se
// lee con el cliente de sesión — si esta función se invocara fuera del
// panel, RLS devolvería 0 filas. requireAdmin() lo corta antes.
export async function getAdminCustomerCurrentCart(profileId: string): Promise<AdminCustomerCurrentCart | null> {
  await requireAdmin()
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('carts')
    .select('id, last_activity_at, cart_items(product_type, product_id, variant_id, size, quantity, added_at)')
    .eq('profile_id', profileId)
    .eq('status', 'active')
    .maybeSingle()
  handleError(error)
  if (!data) return null

  const cart = data as {
    id: string
    last_activity_at: string
    cart_items: {
      product_type: ServerCartLine['productType']
      product_id: string
      variant_id: string | null
      size: string | null
      quantity: number
      added_at: string
    }[] | null
  }

  // Mismo orden que cart_get: línea más reciente primero.
  const lines: ServerCartLine[] = [...(cart.cart_items ?? [])]
    .sort((a, b) => b.added_at.localeCompare(a.added_at))
    .map((r) => ({
      productType: r.product_type,
      productId: r.product_id,
      variantId: r.variant_id,
      size: r.size,
      quantity: r.quantity,
    }))

  const items = await enrichCartLines(lines)

  return {
    lastActivityAt: cart.last_activity_at,
    items,
    totals: computeCartTotals(items),
    unavailableCount: lines.length - items.length,
  }
}
