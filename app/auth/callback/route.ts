import { createClient } from '@/lib/supabase/server'
import { getSafeRedirectPath } from '@/lib/utils/safe_redirect'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  // Reenviado por app/login/page.tsx como parte de redirectTo — preserva
  // a dónde volver tras un login con Google (ej. /carrito, ver requisito
  // "debe regresar automáticamente al checkout").
  const safeNext = getSafeRedirectPath(searchParams.get('next'))

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      return NextResponse.redirect(`${origin}/login`)
    }
  }

  return NextResponse.redirect(`${origin}${safeNext}`)
}