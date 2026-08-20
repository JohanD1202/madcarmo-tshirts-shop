import type { Metadata } from 'next'
import { getTshirtBySlug } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { getTshirtVariantAvailability } from '@/lib/services/stock_availability_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ProductPurchasePanel from '@/components/tshirts/ProductPurchasePanel'
import PriceDisplay from '@/components/ui/PriceDisplay'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import { sanitizeDescriptionHtml, descriptionHtmlToPlainText } from '@/lib/utils/rich_description'

type ProductoPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ProductoPageProps): Promise<Metadata> {
  const { slug } = await params
  const product = await getTshirtBySlug(slug)

  return {
    title: product.meta_title || product.name,
    description: product.meta_description || descriptionHtmlToPlainText(product.description) || `${product.name} — Madcarmo`,
  }
}

export default async function ProductoPage({ params }: ProductoPageProps) {
  const { slug } = await params
  const product = await getTshirtBySlug(slug)

  const promotionsByProduct = await getActivePromotionsForProducts([
    {
      id: product.id,
      categoryIds: product.categories.map((category) => category.id),
      tagIds: product.tags.map((tag) => tag.id),
      genderIds: product.genders.map((gender) => gender.id),
    },
  ])
  const pricing = computeDiscountedPrice(product.price, promotionsByProduct.get(product.id) ?? [])

  // Fase 3: disponibilidad real por variante (solo trae filas para
  // variantes gestionadas, ver getTshirtVariantAvailability) — se resuelve
  // server-side junto con el resto de la página, así el panel de compra no
  // necesita una petición propia solo para pintar el primer render.
  const availabilityByVariantId = await getTshirtVariantAvailability(
    (product.tshirt_variants ?? []).map((variant) => variant.id)
  )

  return (
    <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-2 gap-12">

      <ProductGallery images={product.image} name={product.name} />

      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold">{product.name}</h1>
          <p className="mt-1">
            <TshirtReferenceBadge reference={product.reference} />
          </p>
          <div className="mt-3">
            <PriceDisplay pricing={pricing} size="lg" />
          </div>
        </div>

        <ProductPurchasePanel
          tshirtId={product.id}
          slug={product.slug}
          name={product.name}
          reference={product.reference}
          price={pricing.finalPrice}
          originalPrice={pricing.originalPrice}
          freeShipping={pricing.freeShipping}
          image={product.image[0]?.url ?? '/images/placeholder-product.png'}
          variants={product.tshirt_variants ?? []}
          availability={Array.from(availabilityByVariantId.values())}
        />

        {product.description && (
          <Accordion title="Detalles del producto">
            <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(product.description) }} />
          </Accordion>
        )}
      </div>

    </div>
  )
}
