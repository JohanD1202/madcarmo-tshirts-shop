import { GA4_MEASUREMENT_ID } from '@/lib/constants/ga4'

// SOLO SERVIDOR. Cliente de bajo nivel del endpoint Measurement Protocol de
// GA4 (https://developers.google.com/analytics/devguides/collection/protocol/ga4).
// Único caller: lib/analytics/ga4_purchase_event.ts (evento `purchase`),
// invocado desde lib/payments/wompi_payment_service.ts dentro de after().
//
// Lee GA4_MP_API_SECRET (servidor únicamente — NUNCA al navegador, al
// dataLayer, a una respuesta de error, ni completo a los logs) y
// NEXT_PUBLIC_GA4_MEASUREMENT_ID (público, mismo id que ya usa la etiqueta
// GA4 dentro de GTM).
//
// BEST-EFFORT A PROPÓSITO (ver requisito "el tracking nunca puede romper
// una compra aprobada"): esta función NUNCA lanza. Cualquier fallo (falta
// de configuración, red, timeout de 3s) se traga y se loguea sin datos
// sensibles — el caller además ya corre dentro de after(), así que ni
// siquiera la latencia de este fetch puede demorar la respuesta al webhook
// o a la página de retorno.
//
// El endpoint real (/mp/collect) SIEMPRE responde 204 sin cuerpo, sin
// validar el payload — no hay forma de confirmar aceptación real desde la
// respuesta HTTP. GA4_MP_DEBUG=true (solo para pruebas manuales, nunca en
// Production) cambia al endpoint de validación (/debug/mp/collect), que sí
// devuelve `validationMessages`.
const MP_COLLECT_URL = 'https://www.google-analytics.com/mp/collect'
const MP_DEBUG_COLLECT_URL = 'https://www.google-analytics.com/debug/mp/collect'
const MP_TIMEOUT_MS = 3000

export type Ga4MpEvent = {
  name: string
  params: Record<string, unknown>
}

export type Ga4MpPayload = {
  client_id: string
  events: Ga4MpEvent[]
}

export type SendGa4MeasurementEventResult =
  | { ok: true; debug?: unknown }
  | { ok: false; reason: 'MISSING_API_SECRET' | 'FETCH_FAILED' }

export async function sendGa4MeasurementEvent(payload: Ga4MpPayload): Promise<SendGa4MeasurementEventResult> {
  const eventName = payload.events[0]?.name ?? 'unknown'
  const apiSecret = process.env.GA4_MP_API_SECRET

  if (!apiSecret) {
    console.error('[ga4-mp] Falta configurar GA4_MP_API_SECRET — evento no enviado', { event: eventName })
    return { ok: false, reason: 'MISSING_API_SECRET' }
  }

  const debug = process.env.GA4_MP_DEBUG === 'true'
  const base = debug ? MP_DEBUG_COLLECT_URL : MP_COLLECT_URL
  const url = `${base}?measurement_id=${encodeURIComponent(GA4_MEASUREMENT_ID)}&api_secret=${encodeURIComponent(apiSecret)}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), MP_TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    if (debug) {
      const body = await res.json().catch(() => null)
      console.log('[ga4-mp][debug] validationMessages', { event: eventName, body })
      return { ok: true, debug: body }
    }

    return { ok: true }
  } catch (err) {
    console.error('[ga4-mp] fallo enviando evento a Measurement Protocol (no afecta el pedido)', {
      event: eventName,
      error: err instanceof Error ? err.message : String(err),
    })
    return { ok: false, reason: 'FETCH_FAILED' }
  } finally {
    clearTimeout(timer)
  }
}
