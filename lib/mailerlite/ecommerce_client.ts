// SOLO SERVIDOR. Cliente de bajo nivel de la MailerLite E-commerce API
// (connect.mailerlite.com/api/ecommerce) + el endpoint /subscribers para
// los campos name/phone. Lee MAILERLITE_API_KEY (privada — nunca al
// navegador, ni a una respuesta de API, ni a logs, ni a un mensaje de
// error). Único caller: lib/services/abandoned_cart_mailerlite_service.ts.
//
// Reutiliza la MISMA API key y base URL que lib/newsletter/mailerlite_client.ts
// (Newsletter). NO se toca ese archivo ni el flujo de newsletter: esto es
// una superficie nueva y aislada para la integración de carrito abandonado.
//
// Endpoints usados (verificados en developers.mailerlite.com):
//   POST /ecommerce/shops/:shopId/products          -> crea producto, devuelve data.id
//   POST /ecommerce/shops/:shopId/orders            -> crea order + cart; status:'pending'
//                                                      dispara la automatización "Carrito abandonado"
//   PUT  /ecommerce/shops/:shopId/carts/:cartId     -> fija checkout_url y cart_total del carrito
//   POST /subscribers                               -> upsert de fields.name / fields.phone ({$name})
//
// La moneda de la tienda 98157 ya está configurada como COP en MailerLite;
// Madcarmo maneja los montos COP como enteros, y la API espera `price` /
// `total_price` como número decimal — se envían tal cual (COP no usa
// subunidad en la práctica), NUNCA en centavos (a diferencia de Wompi).

const MAILERLITE_API_BASE = 'https://connect.mailerlite.com/api'

// Store ID de la tienda "Madcarmo" ya creada en MailerLite. Overridable por
// entorno para pruebas, con el valor de producción como respaldo.
export function getEcommerceShopId(): string {
  return process.env.MAILERLITE_ECOMMERCE_SHOP_ID?.trim() || '98157'
}

function getApiKey(): string {
  const key = process.env.MAILERLITE_API_KEY
  if (!key) throw new Error('Falta configurar MAILERLITE_API_KEY')
  return key
}

async function mailerliteFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${MAILERLITE_API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${getApiKey()}`,
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  })

  if (!response.ok) {
    // El cuerpo de error de MailerLite nunca incluye el API key (va en el
    // header) — seguro de propagar recortado.
    const body = await response.text().catch(() => '')
    throw new Error(`MailerLite respondió ${response.status}: ${body.slice(0, 300)}`)
  }

  // Algunas respuestas (ej. PUT carts) pueden no traer cuerpo JSON útil.
  const text = await response.text()
  return (text ? JSON.parse(text) : {}) as T
}

// ---- Subscriber (name / phone -> {$name} en la plantilla) ----

// Upsert nativo de MailerLite por email (POST /subscribers): crea o
// actualiza, idempotente. NO agrega a ningún grupo — el disparo de la
// automatización de carrito abandonado lo hace el order `pending`, no la
// pertenencia a un grupo. Solo sincroniza los campos estándar name/phone.
// Sin nombre ni teléfono, no llama a la API (el order igual creará el
// suscriptor por email).
export async function upsertEcommerceSubscriber(
  email: string,
  opts: { name?: string | null; phone?: string | null } = {}
): Promise<void> {
  const fields: Record<string, string> = {}
  const name = opts.name?.trim()
  const phone = opts.phone?.trim()
  if (name) fields.name = name
  if (phone) fields.phone = phone
  if (Object.keys(fields).length === 0) return

  await mailerliteFetch('/subscribers', {
    method: 'POST',
    body: JSON.stringify({ email, fields }),
  })
}

// ---- Products (sincronización perezosa) ----

export type MailerLiteProductInput = {
  name: string
  price: number
  url: string
  image: string
}

// POST /ecommerce/shops/:shopId/products -> devuelve el id generado por
// MailerLite, que es lo que luego referencian las líneas del order como
// `ecommerce_product_id`.
export async function createEcommerceProduct(input: MailerLiteProductInput): Promise<string> {
  const res = await mailerliteFetch<{ data: { id: string } }>(
    `/ecommerce/shops/${getEcommerceShopId()}/products`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        price: input.price,
        url: input.url,
        image: input.image,
        exclude_from_automations: false,
      }),
    }
  )
  return res.data.id
}

// ---- Orders + Cart ----

export type MailerLiteOrderItemInput = {
  ecommerce_product_id: string
  variant: string
  quantity: number
  price: number
}

export type CreateEcommerceOrderInput = {
  email: string
  items: MailerLiteOrderItemInput[]
  totalPrice: number
}

export type CreateEcommerceOrderResult = {
  orderId: string
  cartId: string | null
}

// POST /ecommerce/shops/:shopId/orders con status:'pending'. MailerLite
// crea el order + el cart y, si hay una automatización "Carrito abandonado"
// configurada, la dispara. Crea el suscriptor por email si no existe
// (create_subscriber:true). accepts_marketing:false — no es una
// suscripción al newsletter, es un evento de e-commerce.
export async function createPendingEcommerceOrder(
  input: CreateEcommerceOrderInput
): Promise<CreateEcommerceOrderResult> {
  const res = await mailerliteFetch<{
    data: { id: string; cart?: { id?: string } | null }
  }>(`/ecommerce/shops/${getEcommerceShopId()}/orders`, {
    method: 'POST',
    body: JSON.stringify({
      customer: {
        email: input.email,
        create_subscriber: true,
        accepts_marketing: false,
      },
      cart: {
        items: input.items.map((item) => ({
          ecommerce_product_id: item.ecommerce_product_id,
          variant: item.variant,
          quantity: item.quantity,
          price: item.price,
        })),
      },
      status: 'pending',
      total_price: input.totalPrice,
    }),
  })

  return { orderId: res.data.id, cartId: res.data.cart?.id ?? null }
}

// PUT /ecommerce/shops/:shopId/carts/:cartId — fija el `checkout_url` (el
// destino del botón "FINALIZAR PEDIDO" del correo) y el `cart_total`. El
// cart no se puede modificar desde el endpoint de orders, por eso esta
// segunda llamada.
export async function setEcommerceCartCheckoutUrl(
  cartId: string,
  checkoutUrl: string,
  cartTotal: number
): Promise<void> {
  await mailerliteFetch(`/ecommerce/shops/${getEcommerceShopId()}/carts/${cartId}`, {
    method: 'PUT',
    body: JSON.stringify({ checkout_url: checkoutUrl, cart_total: cartTotal }),
  })
}
