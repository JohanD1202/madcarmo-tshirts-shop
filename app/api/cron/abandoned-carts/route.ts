import { NextResponse } from 'next/server'
import { processAbandonedCarts } from '@/lib/services/abandoned_cart_mailerlite_service'

// Barrido de carritos abandonados -> MailerLite E-commerce API. Lo invoca
// el job de pg_cron `mailerlite-abandoned-carts` (ver
// 20260924000100_abandoned_cart_mailerlite_cron.sql) con un POST y el
// header `x-cron-secret`. NO requiere sesión de Madcarmo, pero SÍ verifica
// el secreto compartido antes de hacer nada: nadie más puede disparar
// envíos a MailerLite por esta ruta.
//
// Idempotente: processAbandonedCarts se apoya en la RPC
// list_abandoned_cart_attempts_for_mailerlite (misma definición de abandono
// que admin_list_customers) + la tabla mailerlite_abandoned_cart_events, así
// que ejecutarlo de más nunca reenvía un carrito ya enviado.
//
// Node runtime: usa el cliente service_role y `crypto` (tokens de
// recuperación).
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

async function handle(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const result = await processAbandonedCarts()
    return NextResponse.json({ ok: true, ...result })
  } catch (err) {
    console.error('[cron/abandoned-carts] fallo:', err)
    return NextResponse.json({ ok: false, error: 'Fallo el barrido de carritos abandonados' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  return handle(request)
}

// GET permitido con el mismo secreto para poder disparar el barrido a mano
// (curl / navegador con header) sin depender del cron.
export async function GET(request: Request) {
  return handle(request)
}
