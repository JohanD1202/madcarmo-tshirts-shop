// Helpers para leer/escribir listados filtrados vía searchParams — usados
// por los listados de género (/hombre, /mujer, /ninos, /unisex) y por
// /buscar, para no repetir esta lógica en cada page.tsx.

export function toParamArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

// Arma el prefijo de query string a anteponer a `page=N` en los links de
// paginación (ver Pagination.buildHref). Cada valor multi-valuado se repite
// como par clave=valor (categoria=x&categoria=y) en vez de una lista
// separada por comas — mismo formato que ya generaba CategoryFilterBar al
// filtrar. Entradas con valor vacío se omiten (ej. `q` vacío en /buscar).
export function buildQueryPrefix(entries: [string, string][]): string {
  const params = new URLSearchParams()
  for (const [key, value] of entries) {
    if (value) params.append(key, value)
  }
  const qs = params.toString()
  return qs ? `?${qs}&` : '?'
}
