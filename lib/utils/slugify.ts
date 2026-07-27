// Misma estrategia que el backfill SQL de tshirt.slug (ver migración
// 20260727000000_tshirt_gender_slug_visibility.sql): minúsculas, sin
// acentos, separador '-'. Se usa tanto para camisetas como para categorías.
const COMBINING_DIACRITICS = /[̀-ͯ]/g

export function slugify(text: string): string {
  const base = text
    .trim()
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS, '') // quita acentos (equivalente a unaccent)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return base || 'item'
}

// Resuelve colisiones agregando un sufijo numérico incremental, igual que
// el backfill SQL. `exists` debe consultar el slug candidato excluyendo la
// fila actual (en updates) para no chocar contra sí misma.
export async function ensureUniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>
): Promise<string> {
  let candidate = base
  let suffix = 1

  while (await exists(candidate)) {
    suffix += 1
    candidate = `${base}-${suffix}`
  }

  return candidate
}
