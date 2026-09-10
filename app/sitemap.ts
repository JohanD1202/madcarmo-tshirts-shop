import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/constants/site'
import { getSitemapProductSlugs } from '@/lib/seo/sitemap_products'

// Se genera de forma estática y se revalida cada hora: los productos que se
// agreguen / editen / eliminen en Supabase entran o salen del sitemap solos,
// sin tocar este archivo. Con 0 productos devuelve solo las rutas estáticas
// (sigue siendo un sitemap XML válido en /sitemap.xml).
export const revalidate = 3600

// Rutas públicas indexables, SIN parámetros de consulta. Excluidas a
// propósito (no se listan y/o van en robots.ts): /carrito*, /login,
// /registro, /recuperar-contrasena, /mi-cuenta*, /admin*, /auth*, /api*,
// /buscar (resultados con querystring), /newsletter/desuscribir y
// /contacto/pqrsf/[radicado] (requieren token / radicado). Las fichas de
// producto se agregan dinámicamente más abajo.
const STATIC_PATHS = [
  '',
  '/hombre',
  '/mujer',
  '/ninos',
  '/unisex',
  '/gorras',
  '/combos',
  '/sale',
  '/nosotros',
  '/contacto',
  '/centro-de-ayuda',
  '/como-comprar',
  '/como-hacer-una-devolucion',
  '/como-redimir-un-cupon',
  '/entregas-y-devoluciones',
  '/politicas',
  '/preguntas-frecuentes',
  '/terminos-y-condiciones',
  '/rastrear-pedido',
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { tshirts, caps, combos } = await getSitemapProductSlugs()

  const urls = [
    ...STATIC_PATHS.map((path) => `${SITE_URL}${path}`),
    ...tshirts.map((slug) => `${SITE_URL}/producto/${slug}`),
    ...caps.map((slug) => `${SITE_URL}/gorras/${slug}`),
    ...combos.map((slug) => `${SITE_URL}/combos/${slug}`),
  ]

  // Garantía extra anti-duplicados. Los slugs ya son únicos dentro de cada
  // tabla y los prefijos de ruta (/producto, /gorras, /combos) no colisionan
  // entre sí, así que en la práctica no hay nada que deduplicar.
  // Sin `lastModified` / `priority` / `changeFrequency`: las tablas de
  // producto no tienen una fecha de modificación fiable (solo created_at) y
  // Next.js no exige esos atributos.
  return Array.from(new Set(urls)).map((url) => ({ url }))
}
