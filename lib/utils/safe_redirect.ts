// Sanitiza un `next` que viene de un query param (por lo tanto,
// controlado por quien arma la URL) antes de usarlo como destino de
// redirect. Exige una ruta interna que empiece con exactamente un slash:
// rechaza `//evil.com` (protocolo-relativo, algunos navegadores lo tratan
// como salida a otro origen) y cualquier URL absoluta (`http://...`).
// Usado tanto en app/login/page.tsx como en app/auth/callback/route.ts
// para no duplicar esta regla en los dos lugares que la necesitan.
export function getSafeRedirectPath(value: string | null | undefined): string {
  if (value && value.startsWith('/') && !value.startsWith('//')) return value
  return '/'
}
