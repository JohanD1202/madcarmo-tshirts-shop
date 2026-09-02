import { NextResponse } from 'next/server'
import { processAbandonedCarts } from '@/lib/services/abandoned_cart_mailerlite_service'
import { processAbandonedPersistentCarts } from '@/lib/services/abandoned_persistent_cart_mailerlite_service'
import { settleMailerLitePaidOrders } from '@/lib/services/mailerlite_order_settlement_service'

// Barrido de recuperación -> MailerLite E-commerce API. Lo invoca el job de
// pg_cron `mailerlite-abandoned-carts` (ver
// 20260924000100_abandoned_cart_mailerlite_cron.sql) con un POST y el header
// `x-cron-secret`. NO requiere sesión de Madcarmo, pero SÍ verifica el
// secreto compartido antes de hacer nada.
//
// Tres pasos, independientes entre sí (un fallo en uno no aborta los otros):
//   1. settle   -> cierra en MailerLite las órdenes pending cuya identidad
//                  ya compró/pagó (suprime el correo de recuperación).
//   2. payment  -> "Pago Abandonado": payment_attempts no convertidos
//                  (abandoned_checkout).
//   3. cart     -> "Carrito Abandonado": carritos persistentes de usuarios
//                  autenticados inactivos (abandoned_cart).
//
// Todo es idempotente (RPCs + tablas mailerlite_abandoned_cart_events /
// mailerlite_abandoned_cart_sends), así que ejecutarlo de más nunca reenvía
// ni recierra nada.
//
// Node runtime: usa el cliente service_role, `crypto` (tokens de
// recuperación) y el enriquecimiento del carrito.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function isAuthorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false
  const provided =
    request.headers.get('x-cron-secret') ??
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    ''
  return provided === expected
}

async function safe<T>(label: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn()
  } catch (err) {
    console.error(`[cron/abandoned-carts] ${label} falló:`, err)
    return { error: err instanceof Error ? err.message : 'error desconocido' }
  }
}

async function handle(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  const settled = await safe('settle', () => settleMailerLitePaidOrders())
  const payment = await safe('payment', () => processAbandonedCarts())
  const cart = await safe('cart', () => processAbandonedPersistentCarts())

  return NextResponse.json({ ok: true, settled, payment, cart })
}

export async function POST(request: Request) {
  return handle(request)
}

// GET permitido con el mismo secreto para poder disparar el barrido a mano
// (curl / navegador con header) sin depender del cron.
export async function GET(request: Request) {
  return handle(request)
}
