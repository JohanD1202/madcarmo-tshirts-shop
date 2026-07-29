// Solo acepta rutas relativas que empiecen por /admin/camisetas (con o sin
// query string) como destino de "volver a la lista" — el valor viaja por un
// query param (?from=) manipulable por el usuario, así que se valida antes
// de usarlo en un redirect()/router.push() para evitar un open-redirect
// fuera del panel admin.
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (!value) return '/admin/camisetas'
  if (!/^\/admin\/camisetas(\?.*)?$/.test(value)) return '/admin/camisetas'
  return value
}
