import type { Metadata } from 'next'
import { getComboBySlug } from '@/lib/services/combos_service'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ComboPurchasePanel from '@/components/combos/ComboPurchasePanel'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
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
// ese HTML libre (ver bloque "Camisetas incluidas" más abajo): el color que
// el Admin fijó para cada camiseta del Combo (combo_tshirt_items.color, ver
// 20260913000000_combo_tshirt_items_color.sql) junto a su referencia, con el
// mismo círculo relleno que ya usa VariantDisplay.tsx en el resto de la
// tienda. No puede vivir dentro del HTML de `description` sin ensanchar el
// allowlist de sanitizeDescriptionHtml (solo permite negrita/cursiva/
// subrayado/tamaño de letra/saltos de línea, ver rich_description.ts) ni
// arriesgar el texto libre que el admin ya haya escrito a mano ahí — se
// deriva directo de combo_tshirt_items (fuente real), nunca del texto.
// Nunca se muestra un item sin color fijado (color=null): ese caso no tiene
// ningún color "seleccionado" que mostrar (ver combo_tshirt_items.color).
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

        {(combo.description || combo.combo_tshirt_items.length > 0) && (
          <Accordion title="Detalles del producto">
            {combo.combo_tshirt_items.length > 0 && (
              <div className="flex flex-col gap-3 mb-4">
                <p className="font-semibold">Camisetas</p>
                {combo.combo_tshirt_items.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      {item.tshirt.name}
                      <TshirtReferenceBadge reference={item.tshirt.reference} size="sm" />
                    </span>
                    {item.color && <VariantDisplay color={item.color} layout="inline" displaySize="sm" />}
                  </div>
                ))}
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
