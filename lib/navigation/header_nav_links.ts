import type { HeaderNavProductType } from '@/lib/services/header_nav_service'

// Extraído de Header.tsx (vivían como funciones privadas del navbar
// desktop) para que el menú móvil (ver components/layout/MobileNavMenu.tsx)
// pueda construir exactamente los mismos hrefs sin duplicar esta lógica —
// ambos consumen el mismo HeaderNavGender[] (ver header_nav_service.ts).

// Base path del primer nivel (tipo de producto) del dropdown/menú. Camisetas
// tiene ruta propia por género (/hombre, /mujer...); Gorras y Combos son una
// única página pública filtrable por género vía ?genero= (ver
// app/gorras/page.tsx y app/combos/page.tsx) — mismo patrón que ya usa
// CategoryFilterBar para esos dos tipos.
export function productTypeBasePath(type: HeaderNavProductType['type'], genderSlug: string, genderBasePath: string): string {
  if (type === 'tshirt') return genderBasePath
  return `/${type === 'cap' ? 'gorras' : 'combos'}?genero=${genderSlug}`
}

// Href del segundo nivel (colección), agregando ?categoria= sobre el base
// path del tipo de producto correspondiente — mismo query param
// (`categoria`) que ya consumen las 4 páginas de género y /gorras|/combos.
export function collectionHref(type: HeaderNavProductType['type'], genderSlug: string, genderBasePath: string, collectionSlug: string): string {
  const basePath = productTypeBasePath(type, genderSlug, genderBasePath)
  const separator = basePath.includes('?') ? '&' : '?'
  return `${basePath}${separator}categoria=${collectionSlug}`
}
