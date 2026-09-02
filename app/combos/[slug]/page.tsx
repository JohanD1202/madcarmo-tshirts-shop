import type { Metadata } from 'next'
import { getComboBySlug } from '@/lib/services/combos_service'
import { getActivePromotionsForCombos } from '@/lib/services/promotions_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ComboPurchasePanel from '@/components/combos/ComboPurchasePanel'
import PriceDisplay from '@/components/ui/PriceDisplay'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import FooterBenefits from '@/components/layout/FooterBenefits'
import PaymentMethodsRow from '@/components/layout/PaymentMethodsRow'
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
// entre las tres). Server Component, igual estructura que GorraPage. El
// texto libre de "qué incluye" (autogenerado por generateComboDescription en
// ComboForm.tsx, editable a mano por el admin) sigue viviendo únicamente en
// combo.description, mostrado dentro de "Detalles del producto" (Accordion)
// — eso no cambia. Lo que SÍ se agrega acá, estructurado y no como parte de
// ese HTML libre (bloque "Incluye" más abajo): un listado propio de
// camisetas/gorras con cantidad + referencia + su color real, derivado
// directo de combo_tshirt_items/combo_cap_items (fuente real), nunca del
// texto. Camisetas: combo_tshirt_items.color, fijado por el Admin al armar
// el Combo (ver 20260913000000_combo_tshirt_items_color.sql) — ausente
// (NULL) en Combos viejos, ese ítem entonces no muestra ningún círculo
// (nunca se inventa un color). Gorras: a diferencia de camisetas, una gorra
// tiene un único color YA fijo y obligatorio en el propio producto
// (cap.color/cap.color_hex, ver 20260828000002_cap_color.sql) — nunca
// ausente, no requiere ninguna elección del Admin al armar el Combo. Ambos
// casos reutilizan el mismo círculo relleno de VariantDisplay.tsx (el color
// de gorra pasa además su color_hex ya conocido, ver esa prop opcional, para
// no tener que resolverlo por nombre). No puede vivir dentro del HTML de
// `description` sin ensanchar el allowlist de sanitizeDescriptionHtml (solo
// permite negrita/cursiva/subrayado/tamaño de letra/saltos de línea, ver
// rich_description.ts) ni arriesgar el texto libre que el admin ya haya
// escrito a mano ahí.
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

  // Promociones vigentes de este combo (targets combo_id directos, ver
  // getActivePromotionsForCombos) — mismo cálculo de precio que la ficha de
  // gorra (computeDiscountedPrice + PriceDisplay), motor único, sin fórmula
  // paralela para Combos.
  const promotionsForCombo = (await getActivePromotionsForCombos([combo.id])).get(combo.id) ?? []
  const pricing = computeDiscountedPrice(combo.price, promotionsForCombo)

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
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-8 md:py-16 grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-12">

      <ProductGallery images={galleryImages} name={combo.name} />

      <div className="flex flex-col gap-4 md:gap-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{combo.name}</h1>
          <p className="mt-1">
            <TshirtReferenceBadge reference={combo.reference} />
          </p>
          <div className="mt-2 md:mt-3">
            <PriceDisplay pricing={pricing} size="lg" />
          </div>
        </div>

        <ComboPurchasePanel
          comboId={combo.id}
          slug={combo.slug}
          name={combo.name}
          reference={combo.reference}
          price={pricing.finalPrice}
          originalPrice={pricing.originalPrice}
          freeShipping={pricing.freeShipping}
          image={combo.combo_images[0]?.url ?? '/images/placeholder-product.png'}
          sizes={combo.sizes}
          availability={availability}
        />

        {/* Debajo de AGREGAR AL CARRITO / COMPRAR AHORA (ver
            ComboPurchasePanel): los mismos 3 mensajes del footer
            (FooterBenefits, mismo orden y componente, con un gap más
            compacto para esta columna angosta) y el mismo row de medios de
            pago del footer (PaymentMethodsRow) — ambos reutilizados tal
            cual, ver components/layout/Footer.tsx. */}
        <FooterBenefits gapClassName="gap-4 sm:gap-8" />

        <PaymentMethodsRow />

        {(combo.description || combo.combo_tshirt_items.length > 0 || combo.combo_cap_items.length > 0) && (
          <Accordion title="Detalles del producto">
            {(combo.combo_tshirt_items.length > 0 || combo.combo_cap_items.length > 0) && (
              <div className="flex flex-col gap-3 mb-4">
                <p className="font-bold">Incluye</p>

                {combo.combo_tshirt_items.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="font-bold">Camisetas:</p>
                    {combo.combo_tshirt_items.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <span>
                          {item.quantity} {item.tshirt.name} (Referencia: {item.tshirt.reference})
                        </span>
                        {item.color && <VariantDisplay color={item.color} layout="inline" displaySize="sm" />}
                      </div>
                    ))}
                  </div>
                )}

                {combo.combo_cap_items.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="font-bold">Gorras:</p>
                    {combo.combo_cap_items.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <span>
                          {item.quantity} {item.cap.name} (Referencia: {item.cap.reference})
                        </span>
                        <VariantDisplay color={item.cap.color} colorHex={item.cap.color_hex} layout="inline" displaySize="sm" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {combo.description && (
              <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(combo.description) }} />
            )}
          </Accordion>
        )}
      </div>

    </div>
  )
}
