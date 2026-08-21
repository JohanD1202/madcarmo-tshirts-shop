import type { Metadata } from 'next'
import { getComboBySlug } from '@/lib/services/combos_service'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ComboPurchasePanel from '@/components/combos/ComboPurchasePanel'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import type { TshirtImage } from '@/types/database'
import { sanitizeDescriptionHtml, descriptionHtmlToPlainText } from '@/lib/utils/rich_description'

type ComboPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ComboPageProps): Promise<Metadata> {
  const { slug } = await params
  const combo = await getComboBySlug(slug)

  return {
    title: combo.meta_title || combo.name,
    description: combo.meta_description || descriptionHtmlToPlainText(combo.description) || `${combo.name} — Madcarmo`,
  }
}

// Ruta propia (NO /producto/[slug] ni /gorras/[slug]): mismo criterio que
// app/gorras/[slug]/page.tsx (slugs únicos por tabla, sin UNIQUE compartido
// entre las tres). Server Component, igual estructura que GorraPage: sin
// bloque propio de "qué incluye" — ese contenido (qué productos trae el
// Combo, autogenerado por generateComboDescription en ComboForm.tsx) vive
// únicamente en combo.description, mostrado más abajo dentro de "Detalles
// del producto" (ver Accordion), nunca duplicado en otra parte de la
// ficha.
export default async function ComboPage({ params }: ComboPageProps) {
  const { slug } = await params
  const combo = await getComboBySlug(slug)

  // Disponibilidad dinámica del combo (ver get_combo_availability /
  // 20260913010000_combo_derived_stock_availability.sql), resuelta
  // server-side igual que app/producto/[slug]/page.tsx resuelve
  // getVariantAvailability — una fila por cada talla de combo.sizes (o el
  // sentinel 'U' si el combo no incluye camisetas).
  const availabilityByCombo = await getComboAvailability([combo.id])
  const availability = Array.from(availabilityByCombo.get(combo.id)?.values() ?? [])

  // ProductGallery (components/tshirts/ProductGallery.tsx) solo lee
  // `url`/`sequence` de cada imagen — es agnóstico de a qué producto
  // pertenecen (ver mismo patrón en app/gorras/[slug]/page.tsx).
  const galleryImages: TshirtImage[] = combo.combo_images.map((image) => ({
    id: image.id,
    tshirt_id: '',
    url: image.url,
    sequence: image.sequence,
  }))

  return (
    <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-2 gap-12">

      <ProductGallery images={galleryImages} name={combo.name} />

      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold">{combo.name}</h1>
          <p className="mt-1">
            <TshirtReferenceBadge reference={combo.reference} />
          </p>
          <div className="mt-3">
            <span className="text-2xl font-bold text-gray-800 dark:text-gray-200">
              ${combo.price.toLocaleString('es-CO')}
            </span>
          </div>
        </div>

        <ComboPurchasePanel
          comboId={combo.id}
          slug={combo.slug}
          name={combo.name}
          reference={combo.reference}
          price={combo.price}
          image={combo.combo_images[0]?.url ?? '/images/placeholder-product.png'}
          sizes={combo.sizes}
          availability={availability}
        />

        {combo.description && (
          <Accordion title="Detalles del producto">
            <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(combo.description) }} />
          </Accordion>
        )}
      </div>

    </div>
  )
}
