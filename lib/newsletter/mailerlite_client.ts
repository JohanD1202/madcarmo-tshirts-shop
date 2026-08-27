// SOLO SERVIDOR: lee MAILERLITE_API_KEY (privada — nunca debe llegar al
// navegador, incluirse en una respuesta de API, imprimirse en logs, ni
// aparecer en un mensaje de error). Nunca importar este módulo desde un
// componente 'use client'; el único caller es
// lib/services/newsletter_confirmation_service.ts (server-side, tras
// confirmar la suscripción — ver ese archivo para el porqué).
//
// API de MailerLite usada: Connect API (connect.mailerlite.com/api),
// autenticación `Authorization: Bearer <token>` (ver
// developers.mailerlite.com/docs/). Dos endpoints:
//   - POST /subscribers: crea O actualiza por email (upsert nativo de
//     MailerLite — "si el suscriptor ya existe, se actualiza con los
//     nuevos valores", responde 201 si es nuevo, 200 si ya existía).
//     Idempotente por diseño: nunca duplica un suscriptor sin importar
//     cuántas veces se llame con el mismo email, y el array `groups`
//     agrega al grupo sin quitarlo de ningún otro al que ya pertenezca.
//   - GET /groups?filter[name]=...: `filter[name]` hace coincidencia
//     PARCIAL (según la documentación oficial), así que el resultado se
//     filtra acá por igualdad exacta (case-insensitive) antes de usarlo —
//     nunca se asume que el primer resultado es el grupo correcto.

const MAILERLITE_API_BASE = 'https://connect.mailerlite.com/api'

// Nombre sugerido por la tarea. Se usa solo como fallback de búsqueda si
// MAILERLITE_GROUP_ID no está configurado (ver resolveGroupId) — nunca se
// crea el grupo automáticamente: debe existir de antemano en MailerLite
// (con su automatización de bienvenida ya configurada para disparar al
// agregar un suscriptor a este grupo).
const DEFAULT_GROUP_NAME = 'Newsletter Madcarmo'

function getApiKey(): string {
  const key = process.env.MAILERLITE_API_KEY
  if (!key) throw new Error('Falta configurar MAILERLITE_API_KEY')
  return key
}

type MailerLiteGroup = { id: string; name: string }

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
    // El cuerpo de un error de MailerLite no incluye el API key (va en el
    // header, nunca en la respuesta) — seguro de registrar tal cual.
    const body = await response.text().catch(() => '')
    throw new Error(`MailerLite respondió ${response.status}: ${body.slice(0, 300)}`)
  }

  return (await response.json()) as T
}

// Cacheado en memoria del proceso: el id de un grupo no cambia entre
// invocaciones, así que no vale la pena resolverlo por nombre en cada
// suscripción. Se reinicia solo si el proceso se reinicia (comportamiento
// aceptable — no es un dato que cambie en caliente).
let cachedGroupId: string | null = null

// Preferencia: MAILERLITE_GROUP_ID (variable de entorno) si está
// configurado — evita hardcodear el id en código, tal como pide la tarea.
// Si no está configurado, se busca por nombre (MAILERLITE_GROUP_NAME, o el
// nombre sugerido "Newsletter Madcarmo" por defecto) y se cachea el
// resultado. Devuelve null si el grupo no se encuentra (el suscriptor
// igual se crea en MailerLite, solo que sin grupo — ver
// syncNewsletterSubscriberToMailerLite) en vez de fallar: preferible tener
// el suscriptor registrado sin automatización disparada, a no registrarlo
// en absoluto.
async function resolveGroupId(): Promise<string | null> {
  const configured = process.env.MAILERLITE_GROUP_ID?.trim()
  if (configured) return configured

  if (cachedGroupId) return cachedGroupId

  const groupName = process.env.MAILERLITE_GROUP_NAME?.trim() || DEFAULT_GROUP_NAME

  const result = await mailerliteFetch<{ data: MailerLiteGroup[] }>(
    `/groups?filter[name]=${encodeURIComponent(groupName)}&limit=25`
  )

  // filter[name] de MailerLite es coincidencia PARCIAL — se exige igualdad
  // exacta (case-insensitive) acá para no elegir el grupo equivocado si
  // existe más de uno con un nombre parecido.
  const exactMatch = (result.data ?? []).find((group) => group.name.trim().toLowerCase() === groupName.toLowerCase())
  if (!exactMatch) return null

  cachedGroupId = exactMatch.id
  return cachedGroupId
}

export type SyncSubscriberResult = { ok: true } | { ok: false; error: string }

// Registra/actualiza un suscriptor en MailerLite y lo agrega al grupo
// "Newsletter Madcarmo" (o al configurado vía MAILERLITE_GROUP_ID/
// MAILERLITE_GROUP_NAME) — MailerLite es quien dispara la automatización
// de bienvenida (correo con MADCARMO10, personalizado con $name) al entrar
// a ese grupo; este cliente nunca envía ningún correo por sí mismo, ni
// siquiera como fallback si algo falla. Idempotente: llamar dos veces con
// el mismo email nunca crea un duplicado ni reenvía la bienvenida dos
// veces (eso lo decide la propia automatización de MailerLite, configurada
// para disparar una sola vez por suscriptor) — reintentar esta función
// tras un fallo es seguro.
//
// `name` se envía dentro de `fields.name` — el campo ESTÁNDAR de
// MailerLite (no un campo personalizado: la propia API lo documenta junto
// a last_name/company/country/phone/etc. como parte del objeto `fields`
// que ya trae cada suscriptor por defecto). Es ese mismo campo el que
// alimenta la etiqueta de personalización $name dentro del editor de
// MailerLite — nunca se envía literalmente el texto "$name" como valor,
// eso lo resuelve MailerLite al momento de enviar. NULL/undefined/vacío
// omite ese campo por completo (nunca se manda una cadena vacía) — cubre
// suscriptores de antes de que este campo existiera en Madcarmo.
//
// `discountPercentage` viaja dentro de `fields.newsletter_discount` — el
// campo PERSONALIZADO ya creado a mano en MailerLite (nombre exacto pedido
// por la tarea, coincide con la variable que ya usa la plantilla del
// correo de bienvenida). Se envía como número (1-100), nunca como texto
// con el símbolo "%" — MailerLite es quien decide cómo formatearlo al
// renderizar la plantilla. Únicamente sirve para PERSONALIZAR el texto del
// correo: nunca es la fuente de verdad del descuento real (eso lo sigue
// validando el checkout server-side contra discount_codes/MADCARMO10, ver
// lib/services/discount_code_service.ts — este valor nunca se usa para
// calcular un cobro). El llamador (requestNewsletterSubscriptionAction) lo
// obtiene siempre de newsletter_settings vía getNewsletterDiscountPercentage()
// — la misma función que ya usa Admin -> Promociones — nunca hardcodeado
// acá. undefined/null (ej. si esa lectura falló) omite el campo por
// completo en vez de mandar un valor inventado.
export async function syncNewsletterSubscriberToMailerLite(
  email: string,
  name?: string | null,
  discountPercentage?: number | null
): Promise<SyncSubscriberResult> {
  try {
    const groupId = await resolveGroupId()
    const trimmedName = name?.trim() || null

    const fields: Record<string, string | number> = {}
    if (trimmedName) fields.name = trimmedName
    if (typeof discountPercentage === 'number' && Number.isFinite(discountPercentage)) {
      fields.newsletter_discount = discountPercentage
    }

    await mailerliteFetch('/subscribers', {
      method: 'POST',
      body: JSON.stringify({
        email,
        ...(Object.keys(fields).length > 0 ? { fields } : {}),
        ...(groupId ? { groups: [groupId] } : {}),
      }),
    })

    return { ok: true }
  } catch (err) {
    // Nunca se registra el header Authorization ni el valor de
    // MAILERLITE_API_KEY — el error de mailerliteFetch ya excluye ambos.
    return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido sincronizando con MailerLite' }
  }
}
