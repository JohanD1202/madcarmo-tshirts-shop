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

// `stage` del order — es EL discriminador entre las dos automatizaciones de
// abandono de MailerLite (verificado contra la API real, la doc no lo
// documenta):
//   * 'cart'     -> dispara el trigger `abandoned_cart`     (= "Carrito Abandonado")
//   * 'checkout' -> dispara el trigger `abandoned_checkout`  (= "Pago Abandonado")
// (los únicos dos valores que acepta el PUT/POST; 'purchased'/'pending' dan 422.)
// `checkout_url` NO es el discriminador: es solo el destino del botón "FINALIZAR
// PEDIDO" del bloque de correo y hace falta en AMBOS casos.
export type EcommerceOrderStage = 'cart' | 'checkout'

export type CreateEcommerceOrderInput = {
  email: string
  items: MailerLiteOrderItemInput[]
  totalPrice: number
  stage: EcommerceOrderStage
}

export type CreateEcommerceOrderResult = {
  orderId: string
  cartId: string | null
}

// POST /ecommerce/shops/:shopId/orders con status:'pending' y el `stage`
// dado. MailerLite crea el order + el cart y dispara la automatización de
// abandono que corresponda al stage. Crea el suscriptor por email si no
// existe (create_subscriber:true). accepts_marketing:true — sin él MailerLite
// NO dispara las automatizaciones de e-commerce. Es seguro porque los dos
// únicos callers (pipelines de abandono) solo llegan acá con emails que son
// suscriptores confirmed del Newsletter de Madcarmo (RPC + defensa en el
// servicio, ver 20261019000000); un no suscrito nunca llama a esta función.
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
        accepts_marketing: true,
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
      stage: input.stage,
      total_price: input.totalPrice,
    }),
  })

  return { orderId: res.data.id, cartId: res.data.cart?.id ?? null }
}

// PUT /ecommerce/shops/:shopId/carts/:cartId — fija el `checkout_url` y el
// `cart_total`. El cart no se puede modificar desde el endpoint de orders,
// por eso esta segunda llamada.
//
// `checkout_url` es el destino del botón "FINALIZAR PEDIDO" que el bloque de
// correo de MailerLite GENERA AUTOMÁTICAMENTE (no hay campo de URL editable
// en el editor). Hace falta en AMBOS pipelines — sin él el botón queda sin
// enlace. NO influye en qué automatización dispara: eso lo decide `stage`
// del order (ver createPendingEcommerceOrder).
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

// PUT /ecommerce/shops/:shopId/orders/:orderId con status:'complete'.
// MailerLite documenta que pasar un order a `complete` dispara las
// automatizaciones de compra (Madcarmo no tiene ninguna) y CANCELA
// cualquier automatización de carrito/checkout abandonado ya disparada para
// ese order. Se usa como SUPRESIÓN: cuando el cliente termina pagando, la
// orden `pending` que se creó para el correo de recuperación se cierra y el
// correo no sale. `status` es el único campo actualizable del order (el
// `cart` y el `customer` no se pueden tocar por PUT).
export async function completeEcommerceOrder(orderId: string): Promise<void> {
  await mailerliteFetch(`/ecommerce/shops/${getEcommerceShopId()}/orders/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'complete' }),
  })
}
