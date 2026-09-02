import type { Metadata } from 'next'
import { getTshirtBySlug } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import { getRecommendedTshirtsForProduct } from '@/lib/services/tshirt_recommendations_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ProductPurchasePanel from '@/components/tshirts/ProductPurchasePanel'
import RecommendedProductsCarousel from '@/components/tshirts/RecommendedProductsCarousel'
import PriceDisplay from '@/components/ui/PriceDisplay'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import FooterBenefits from '@/components/layout/FooterBenefits'
import PaymentMethodsRow from '@/components/layout/PaymentMethodsRow'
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
  // variantes gestionadas, ver getVariantAvailability) — se resuelve
  // server-side junto con el resto de la página, así el panel de compra no
  // necesita una petición propia solo para pintar el primer render.
  const availabilityByVariantId = await getVariantAvailability(
    (product.tshirt_variants ?? []).map((variant) => variant.id)
  )

  // "Productos recomendados" (ver lib/services/tshirt_recommendations_service.ts
  // para el algoritmo de prioridad): mismo patrón de batching que
  // app/page.tsx (Home) — promociones y disponibilidad de TODAS las
  // recomendadas resueltas en una sola llamada cada una, nunca una consulta
  // por tarjeta.
  const recommendedTshirts = await getRecommendedTshirtsForProduct(product)
  const recommendedPromotionsByProduct = recommendedTshirts.length > 0
    ? await getActivePromotionsForProducts(
        recommendedTshirts.map((item) => ({
          id: item.id,
          categoryIds: item.categories.map((category) => category.id),
          tagIds: item.tags.map((tag) => tag.id),
          genderIds: item.genders.map((gender) => gender.id),
        }))
      )
    : new Map()
  const recommendedAvailabilityByVariantId = await getVariantAvailability(
    recommendedTshirts.flatMap((item) => (item.tshirt_variants ?? []).map((variant) => variant.id))
  )

  return (
    <>
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-8 md:py-16 grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-12">

      <ProductGallery images={product.image} name={product.name} />

      <div className="flex flex-col gap-4 md:gap-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{product.name}</h1>
          <p className="mt-1">
            <TshirtReferenceBadge reference={product.reference} />
          </p>
          <div className="mt-2 md:mt-3">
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
          genderSlugs={product.genders.map((gender) => gender.slug)}
          madeToOrder={product.made_to_order}
        />

        {/* Debajo de AGREGAR AL CARRITO / COMPRAR AHORA (ver
            ProductPurchasePanel): los mismos 3 mensajes del footer
            (FooterBenefits, mismo orden y componente, con un gap más
            compacto para esta columna angosta) y el mismo row de medios de
            pago del footer (PaymentMethodsRow) — ambos reutilizados tal
            cual, sin duplicar logos ni componentes, ver
            components/layout/Footer.tsx. */}
        <FooterBenefits gapClassName="gap-4 sm:gap-8" />

        <PaymentMethodsRow />

        {product.description && (
          <Accordion title="Detalles del producto">
            <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(product.description) }} />
          </Accordion>
        )}
      </div>

    </div>

    {/* Debajo de la descripción/detalles del producto, a todo el ancho de
        la página (no dentro de la columna angosta de arriba) — ver
        requisito "Productos recomendados". Si el algoritmo no encuentra
        ningún candidato (ej. catálogo con una sola camiseta pública), la
        sección entera se omite en vez de mostrar un carrusel vacío.
        max-w-7xl (no max-w-6xl, distinto del bloque de arriba): mismo ancho
        de contenedor que usan las secciones de producto del Home
        (app/page.tsx) y ProductGrid.tsx, para que las cards del carrusel
        midan exactamente lo mismo que en el resto del catálogo — ver
        requisito "mismo tamaño, mismo aspect ratio". Título centrado con la
        misma tipografía de título de sección que usa el Home (text-4xl
        font-semibold tracking-wide). */}
    {recommendedTshirts.length > 0 && (
      <div className="max-w-7xl mx-auto px-4 md:px-6 pb-10 md:pb-16">
        <h2 className="text-xl md:text-3xl font-semibold tracking-wide text-center mb-6 md:mb-10">PRODUCTOS RECOMENDADOS</h2>
        <RecommendedProductsCarousel
          products={recommendedTshirts}
          promotionsByProduct={recommendedPromotionsByProduct}
          availabilityByVariantId={recommendedAvailabilityByVariantId}
        />
      </div>
    )}
    </>
  )
}
