import Link from 'next/link'
import HeroSection from '@/components/home/HeroSection'
import ProductCard from '@/components/ui/ProductCard'
import ProductListView from '@/components/analytics/ProductListView'
import PromotionView from '@/components/analytics/PromotionView'
import { GA4_PRODUCT_LISTS, tshirtsToGa4ListItems, type Ga4ProductListKey } from '@/lib/analytics/ga4_product_list'
import { getPublicTshirtsPage, getSaleTshirtsPage } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { getActiveCampaign } from '@/lib/services/campaigns_service'
import { getCampaignHeroMedia } from '@/lib/services/campaign_hero_media_service'
import { getGenderId } from '@/lib/services/genders_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import type { Tshirt } from '@/types/database'

export const revalidate = 60

const SECTION_SIZE = 8

type Section = {
  title: string
  subtitle: string
  href: string
  products: Tshirt[]
  // Lista GA4 (view_item_list) que representa esta sección del Home — cada
  // sección del Home es su propia lista, distinta de la del listado
  // completo (/hombre, /sale…). Ver GA4_PRODUCT_LISTS.
  listKey: Ga4ProductListKey
}

export default async function Home() {
  const [hombreId, mujerId, ninosId, unisexId] = await Promise.all([
    getGenderId('hombre'),
    getGenderId('mujer'),
    getGenderId('niños'),
    getGenderId('unisex'),
  ])

  const [hombre, mujer, ninos, unisex, sale, activeCampaign] = await Promise.all([
    getPublicTshirtsPage({ genderIds: [hombreId] }, { pageSize: SECTION_SIZE }),
    getPublicTshirtsPage({ genderIds: [mujerId] }, { pageSize: SECTION_SIZE }),
    getPublicTshirtsPage({ genderIds: [ninosId] }, { pageSize: SECTION_SIZE }),
    getPublicTshirtsPage({ genderIds: [unisexId] }, { pageSize: SECTION_SIZE }),
    getSaleTshirtsPage({ pageSize: SECTION_SIZE }),
    getActiveCampaign(),
  ])

  // Sin campaña activa, o campaña activa sin Heroes subidos todavía: array
  // vacío, y HeroSection cae automáticamente al Hero estático de siempre
  // (ver HeroSection.tsx) — compatibilidad total con campañas creadas antes
  // de esta funcionalidad.
  const heroMedia = activeCampaign ? await getCampaignHeroMedia(activeCampaign.id) : []

  const sections: Section[] = [
    { title: 'Hombre', subtitle: 'Cortes modernos, estilo auténtico', href: '/hombre', products: hombre.items, listKey: 'home_hombre' },
    { title: 'Mujer', subtitle: 'Diseños únicos, oversized por naturaleza', href: '/mujer', products: mujer.items, listKey: 'home_mujer' },
    { title: 'Niños', subtitle: 'Comodidad y diseños divertidos', href: '/ninos', products: ninos.items, listKey: 'home_ninos' },
    { title: 'Unisex', subtitle: 'Estilo sin distinción de género', href: '/unisex', products: unisex.items, listKey: 'home_unisex' },
    { title: 'Sale', subtitle: 'Descuentos por tiempo limitado', href: '/sale', products: sale.items, listKey: 'home_sale' },
  ]

  // Resolución de promociones para las secciones por género juntas (Sale ya
  // trae la suya propia, calculada al ordenar por promoción dentro de
  // getSaleTshirtsPage — reutilizarla evita recalcularla una segunda vez
  // para los mismos productos, ver sale.promotionsByProduct) — evita
  // round-trips separados a la misma tabla pequeña de promociones.
  const genderSectionProducts = [...hombre.items, ...mujer.items, ...ninos.items, ...unisex.items]
  const promotionsForGenderSections = await getActivePromotionsForProducts(
    genderSectionProducts.map((product) => ({
      id: product.id,
      categoryIds: product.categories.map((category) => category.id),
      tagIds: product.tags.map((tag) => tag.id),
      genderIds: product.genders.map((gender) => gender.id),
    }))
  )
  const promotionsByProduct = new Map([...promotionsForGenderSections, ...sale.promotionsByProduct])

  // Corrección "límite de cantidad de camisetas" (mismo patrón que
  // app/gorras/page.tsx): disponibilidad real para todas las variantes de
  // todos los productos listados en TODAS las secciones (incluida Sale, a
  // diferencia de promotionsForGenderSections arriba) resuelta una sola vez.
  const allProducts = sections.flatMap((section) => section.products)
  const availabilityByVariantId = await getVariantAvailability(
    allProducts.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])
  )

  return (
    <main className="w-full">
      {/* 🔥 HERO */}
      <HeroSection
        heroMedia={heroMedia}
        heroTitle={activeCampaign?.hero_title ?? null}
        heroSubtitle={activeCampaign?.hero_subtitle ?? null}
      />

      {/* view_promotion — SOLO cuando el Hero muestra un creative real de una
          campaña temática vigente (con Heroes subidos). "normal" es la base
          permanente de la tienda, no una promoción; sin Heroes, HeroSection
          cae al video estático por defecto — tampoco es una promoción. */}
      {activeCampaign && activeCampaign.campaign_type !== 'normal' && heroMedia.length > 0 && (
        <PromotionView
          promotion_id={activeCampaign.id}
          promotion_name={activeCampaign.name}
          creative_name={activeCampaign.hero_title ?? activeCampaign.name}
          creative_slot="home_hero"
          location_id="home"
        />
      )}

      {sections.map((section) => (
        section.products.length > 0 && (
          <section key={section.title} className="max-w-7xl mx-auto px-6 py-16">
            <div className="mb-10 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-4xl font-semibold tracking-wide">{section.title}</h2>
                <p className="text-gray-500 dark:text-gray-400 mt-2">{section.subtitle}</p>
              </div>
              <Link
                href={section.href}
                className="text-sm underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400 transition shrink-0"
              >
                Ver todo
              </Link>
            </div>

            <ProductListView
              listId={GA4_PRODUCT_LISTS[section.listKey].id}
              listName={GA4_PRODUCT_LISTS[section.listKey].name}
              items={tshirtsToGa4ListItems(section.products, promotionsByProduct)}
            />

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-8">
              {section.products.map((product) => (
                <ProductCard
                  key={product.id}
                  id={product.id}
                  slug={product.slug}
                  image={product.image[0]?.url || '/images/placeholder-product.png'}
                  secondaryImage={product.image[1]?.url || product.image[0]?.url || '/images/placeholder-product.png'}
                  name={product.name}
                  reference={product.reference}
                  price={product.price}
                  variants={product.tshirt_variants ?? []}
                  promotions={promotionsByProduct.get(product.id) ?? []}
                  availabilityByVariantId={availabilityByVariantId}
                />
              ))}
            </div>
          </section>
        )
      ))}
    </main>
  )
}
