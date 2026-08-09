// La ruta de "niños" es /ninos (sin ñ), pero el slug sembrado en la tabla
// genders es 'niños' (con ñ) — mismo valor que ya usan las 4 páginas de
// género y getGenderId. No se puede derivar la ruta con `/${slug}` directo.
// Compartido entre Header (GenderNavLink) y Footer (enlaces de colección):
// única fuente de verdad para no repetir este mapeo en dos archivos.
export const GENDER_BASE_PATHS: Record<string, string> = {
  hombre: '/hombre',
  mujer: '/mujer',
  niños: '/ninos',
  unisex: '/unisex',
}
