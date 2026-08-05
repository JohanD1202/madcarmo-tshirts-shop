// Solo acepta rutas relativas que empiecen por `basePath` (con o sin query
// string) como destino de "volver a la lista" — el valor viaja por un query
// param (?from=) manipulable por el usuario, así que se valida antes de
// usarlo en un redirect()/router.push() para evitar un open-redirect fuera
// del panel admin. `basePath` por defecto es /admin/camisetas (único caller
// hasta agregar /admin/pedidos, ver app/admin/pedidos/[id]/page.tsx).
export function sanitizeReturnTo(value: string | null | undefined, basePath: string = '/admin/camisetas'): string {
  if (!value) return basePath
  const pattern = new RegExp(`^${basePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?.*)?$`)
  if (!pattern.test(value)) return basePath
  return value
}
