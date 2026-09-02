import { createClient } from '@supabase/supabase-js'

// Slugs de productos con página pública indexable, para app/sitemap.ts.
//
// SOLO SERVIDOR. Usa un cliente anónimo SIN cookies (no necesita sesión: solo
// lee datos públicos) — así el sitemap se genera de forma estática y se
// revalida por tiempo, sin depender de next/headers ni de la service_role
// key. Selecciona únicamente `slug` (+ `id` para el filtro de categoría de
// camisetas); nunca imágenes, descripciones ni datos privados.
//
// Reglas de visibilidad — IDÉNTICAS a las de la tienda (ver
// lib/infrastructure/datasources/tshirts_datasource_impl.ts /
// caps_datasource_impl.ts / combos_datasource_impl.ts):
//   * camiseta -> is_visible = true  Y  al menos una categoría activa
//   * gorra    -> is_visible = true
//   * combo    -> is_visible = true
// "Bajo pedido" (made_to_order) NO se filtra: es independiente de is_visible.
//
// TOLERANTE A FALLOS: si Supabase falla o si no hay productos (base de datos
// vacía), devuelve listas vacías. El sitemap sigue siendo XML válido con solo
// las rutas estáticas.

export type SitemapProductSlugs = {
  tshirts: string[]
  caps: string[]
  combos: string[]
}

const EMPTY: SitemapProductSlugs = { tshirts: [], caps: [], combos: [] }

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}

function uniqueNonEmpty(slugs: unknown[]): string[] {
  return Array.from(
    new Set(slugs.filter((s): s is string => typeof s === 'string' && s.length > 0))
  )
}

export async function getSitemapProductSlugs(): Promise<SitemapProductSlugs> {
  try {
    const supabase = anonClient()

    const [activeCategoryRes, tshirtRes, capRes, comboRes] = await Promise.all([
      supabase
        .from('tshirt_categories')
        .select('tshirt_id, categories!inner(active)')
        .eq('categories.active', true),
      supabase.from('tshirt').select('id, slug').eq('is_visible', true),
      supabase.from('cap').select('slug').eq('is_visible', true),
      supabase.from('combo').select('slug').eq('is_visible', true),
    ])

    if (activeCategoryRes.error || tshirtRes.error || capRes.error || comboRes.error) {
      console.error('[sitemap] error leyendo productos de Supabase:', {
        activeCategory: activeCategoryRes.error?.message,
        tshirt: tshirtRes.error?.message,
        cap: capRes.error?.message,
        combo: comboRes.error?.message,
      })
      return EMPTY
    }

    const activeCategoryTshirtIds = new Set(
      (activeCategoryRes.data ?? []).map((row) => row.tshirt_id as string)
    )

    const tshirts = uniqueNonEmpty(
      (tshirtRes.data ?? [])
        .filter((row) => activeCategoryTshirtIds.has(row.id as string))
        .map((row) => row.slug)
    )

    return {
      tshirts,
      caps: uniqueNonEmpty((capRes.data ?? []).map((row) => row.slug)),
      combos: uniqueNonEmpty((comboRes.data ?? []).map((row) => row.slug)),
    }
  } catch (err) {
    console.error('[sitemap] fallo inesperado leyendo productos:', err)
    return EMPTY
  }
}
