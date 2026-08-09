import { NextRequest, NextResponse } from 'next/server'
import { searchProducts } from '@/lib/services/search_service'

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q') ?? ''
  const result = await searchProducts(query)

  return NextResponse.json(result)
}
