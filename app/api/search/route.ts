import { NextRequest, NextResponse } from 'next/server'
import { searchProducts } from '@/lib/services/search_service'
import { withIpRateLimit } from '@/lib/security/rate_limit'

export async function GET(request: NextRequest) {
  // SEGURIDAD (Fase 2 · H3): endpoint público, sin auth, que dispara 2-3
  // consultas a la BD por llamada. Un bot puede generar miles de consultas.
  // 20/min por IP permite navegación y tipeo normales (el buscador ya
  // debouncea en el cliente) y corta el abuso automatizado. failOpen: un
  // fallo transitorio del rate limiter no debe tumbar la búsqueda.
  const rl = await withIpRateLimit('search', 20, 60)
  if (!rl.allowed) {
    return NextResponse.json(
      { suggestions: [], products: [], rateLimited: true },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds || 60) } }
    )
  }

  const query = request.nextUrl.searchParams.get('q') ?? ''
  const result = await searchProducts(query)

  return NextResponse.json(result)
}
