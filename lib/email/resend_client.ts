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
export function getEmailFrom(): string {
  return process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev'
}

// Único punto de contacto con el SDK de Resend para enviar un correo ya
// renderizado — reutilizado por todos los servicios de email (order,
// account, ...) para no duplicar esta llamada en cada uno.
export type SendResult = { ok: true } | { ok: false; error: string }

export async function sendEmail(to: string, subject: string, html: string): Promise<SendResult> {
  const { error } = await getResendClient().emails.send({
    from: getEmailFrom(),
    to,
    subject,
    html,
  })

  if (error) return { ok: false, error: error.message }
  return { ok: true }
}
