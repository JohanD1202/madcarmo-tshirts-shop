import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Cualquier redirect de abajo DEBE arrastrar las cookies que Supabase
  // escribió en `supabaseResponse` (rotación del token tras un refresh
  // exitoso, o borrado de la sesión tras uno fallido). Sin esto, cada
  // `NextResponse.redirect` nuevo descarta esos `Set-Cookie` y el navegador
  // reenvía en el siguiente request un refresh token ya consumido/muerto —
  // el bucle de "Invalid Refresh Token: Refresh Token Not Found".
  const redirectTo = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url))
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    return response
  }

  const { data: { user }, error } = await supabase.auth.getUser()

  // Refresh token que el servidor de Auth ya no reconoce (rotado y
  // consumido, revocado, o estado de auth reseteado en dev): getUser() ya
  // devolvió user = null, pero la cookie de sesión muerta sigue en el
  // navegador y se reintenta en CADA request. Se cierra la sesión localmente
  // (scope 'local' = sin ida al servidor) únicamente para que `setAll` EMITA
  // el borrado de esas cookies — así el navegador deja de mandar el token
  // muerto y el error no se repite. No se oculta el error: se corrige su
  // causa (la cookie que nunca se limpiaba).
  if (error && (error.code === 'refresh_token_not_found' || /refresh token/i.test(error.message))) {
    await supabase.auth.signOut({ scope: 'local' })
  }

  // /login, /registro y /recuperar-contrasena son solo para visitantes sin
  // sesión — con sesión activa no tiene sentido mostrarlas.
  const GUEST_ONLY_PATHS = ['/login', '/registro', '/recuperar-contrasena']
  if (GUEST_ONLY_PATHS.some((path) => request.nextUrl.pathname.startsWith(path)) && user) {
    return redirectTo('/')
  }

  if (request.nextUrl.pathname.startsWith('/mi-cuenta') && !user) {
    return redirectTo('/login')
  }

  if (request.nextUrl.pathname.startsWith('/admin')) {
    if (!user) {
      return redirectTo('/login')
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'admin') {
      return redirectTo('/')
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
