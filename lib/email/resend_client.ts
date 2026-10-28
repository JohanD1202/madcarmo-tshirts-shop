import { Resend } from 'resend'

// Instancia única reutilizada entre invocaciones del proceso de servidor
// (no se recrea con cada envío) — mismo patrón perezoso que
// lib/supabase/client.ts, pero con una sola instancia en vez de una por
// llamada, porque el SDK de Resend no está atado a ninguna sesión/cookies.
let client: Resend | null = null

export function getResendClient(): Resend {
  if (!client) {
    client = new Resend(process.env.RESEND_API_KEY)
  }
  return client
}

// Remitente de todos los correos transaccionales. onboarding@resend.dev es
// la dirección de pruebas de Resend (sin dominio propio verificado
// todavía): solo entrega al correo dueño de la cuenta de Resend. Cuando se
// verifique un dominio propio (ver resend.com/domains), basta con
// actualizar RESEND_FROM_EMAIL en .env — nada en el código depende del
// dominio actual.
//
// El valor se normaliza quitando espacios y UN par de comillas envolventes
// (dobles o simples, iguales en ambos extremos): en .env local el valor va
// entre comillas (`"MADCARMO <...>"`) y dotenv las quita, pero un panel de
// variables de entorno puede guardarlas literales, y Resend rechaza
// `"MADCARMO <...>"` con 422 "Invalid from field". No valida ni corrige
// nada más: un remitente mal formado por otra razón llega igual a Resend y
// su error de validación sigue visible.
export function getEmailFrom(): string {
  const from = process.env.RESEND_FROM_EMAIL?.trim().replace(/^(["'])(.*)\1$/, '$2').trim()
  return from || 'onboarding@resend.dev'
}

// Único punto de contacto con el SDK de Resend para enviar un correo ya
// renderizado — reutilizado por todos los servicios de email (order,
// account, ...) para no duplicar esta llamada en cada uno.
export type SendResult = { ok: true } | { ok: false; error: string }

// content: Buffer en memoria (nunca una ruta a disco/Storage) — pensado
// para el adjunto temporal de "pedido empacado" (ver requisito "la imagen
// NO debe guardarse permanentemente"): vive únicamente durante esta
// invocación y se descarta al terminar, sin tocar filesystem/Storage/DB.
// contentId, si se define, hace que Resend lo entregue como inline (
// referenciable en el HTML como `cid:...`) en vez de adjunto descargable.
export type EmailAttachment = { filename: string; content: Buffer; contentType?: string; contentId?: string }

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  options?: { attachments?: EmailAttachment[]; replyTo?: string }
): Promise<SendResult> {
  const { error } = await getResendClient().emails.send({
    from: getEmailFrom(),
    to,
    subject,
    html,
    ...(options?.attachments?.length ? { attachments: options.attachments } : {}),
    ...(options?.replyTo ? { replyTo: options.replyTo } : {}),
  })

  if (error) return { ok: false, error: error.message }
  return { ok: true }
}
