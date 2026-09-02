import type { Metadata } from 'next'
import { getCapBySlug } from '@/lib/services/caps_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import { getActivePromotionsForCaps } from '@/lib/services/promotions_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import ProductGallery from '@/components/tshirts/ProductGallery'
import CapPurchasePanel from '@/components/caps/CapPurchasePanel'
import PriceDisplay from '@/components/ui/PriceDisplay'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import FooterBenefits from '@/components/layout/FooterBenefits'
import PaymentMethodsRow from '@/components/layout/PaymentMethodsRow'
import type { TshirtImage } from '@/types/database'
import { sanitizeDescriptionHtml, descriptionHtmlToPlainText } from '@/lib/utils/rich_description'

type GorraPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: GorraPageProps): Promise<Metadata> {
  const { slug } = await params
  const cap = await getCapBySlug(slug)

  return {
    title: cap.meta_title || cap.name,
    description: cap.meta_description || descriptionHtmlToPlainText(cap.description) || `${cap.name} — Madcarmo`,
  }
}

// Ruta propia (NO /producto/[slug]): tshirt y cap tienen slugs únicos cada
// uno en su propia tabla, sin UNIQUE compartido entre las dos — reutilizar
// /producto/[slug] arriesgaría una colisión de slugs entre una camiseta y
// una gorra. Server Component, igual que app/producto/[slug]/page.tsx —
// resuelve la promoción vigente de la gorra (getActivePromotionsForCaps) y
// muestra el precio con computeDiscountedPrice + PriceDisplay, igual que la
// ficha de camiseta.
export default async function GorraPage({ params }: GorraPageProps) {
  const { slug } = await params
  const cap = await getCapBySlug(slug)

  // ProductGallery (components/tshirts/ProductGallery.tsx) solo lee
  // `url`/`sequence` de cada imagen — es agnóstico de a qué producto
  // pertenecen, pero está tipado a TshirtImage[]. Se adapta la forma de
  // cap_images acá (sin tocar ese componente): tshirt_id nunca se usa
  // adentro, así que un valor vacío es inofensivo.
  const galleryImages: TshirtImage[] = cap.cap_images.map((image) => ({
    id: image.id,
    tshirt_id: '',
    url: image.url,
    sequence: image.sequence,
  }))

  // Fase 4A: disponibilidad real de la única variante de esta gorra (solo
  // trae una fila si está gestionada, ver getVariantAvailability) —
  // resuelta server-side junto con el resto de la página, igual patrón que
  // app/producto/[slug]/page.tsx.
  const variant = cap.cap_variants[0]
  const availabilityByVariantId = variant ? await getVariantAvailability([], [variant.id]) : new Map()

  // Promociones vigentes de esta gorra (targets cap_id directos +
  // applies_to_all_caps, ver getActivePromotionsForCaps) — mismo cálculo de
  // precio que la ficha de camiseta (computeDiscountedPrice + PriceDisplay).
  const promotionsForCap = (await getActivePromotionsForCaps([cap.id])).get(cap.id) ?? []
  const pricing = computeDiscountedPrice(cap.price, promotionsForCap)

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-8 md:py-16 grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-12">

      <ProductGallery images={galleryImages} name={cap.name} />

      <div className="flex flex-col gap-4 md:gap-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{cap.name}</h1>
          <p className="mt-1">
            <TshirtReferenceBadge reference={cap.reference} />
          </p>
          <div className="mt-2 md:mt-3">
            <PriceDisplay pricing={pricing} size="lg" />
          </div>
        </div>

        <CapPurchasePanel
          capId={cap.id}
          slug={cap.slug}
          name={cap.name}
          reference={cap.reference}
          price={pricing.finalPrice}
          originalPrice={pricing.originalPrice}
          freeShipping={pricing.freeShipping}
          color={cap.color}
          image={cap.cap_images[0]?.url ?? '/images/placeholder-product.png'}
          variant={variant}
          availability={variant ? availabilityByVariantId.get(variant.id) : undefined}
          madeToOrder={cap.made_to_order}
        />

        {/* Debajo de AGREGAR AL CARRITO / COMPRAR AHORA (ver
            CapPurchasePanel): los mismos 3 mensajes del footer
            (FooterBenefits, mismo orden y componente, con un gap más
            compacto para esta columna angosta) y el mismo row de medios de
            pago del footer (PaymentMethodsRow) — ambos reutilizados tal
            cual, ver components/layout/Footer.tsx. */}
        <FooterBenefits gapClassName="gap-4 sm:gap-8" />

        <PaymentMethodsRow />

        {cap.description && (
          <Accordion title="Detalles del producto">
            <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(cap.description) }} />
          </Accordion>
        )}
      </div>

    </div>
  )
}
