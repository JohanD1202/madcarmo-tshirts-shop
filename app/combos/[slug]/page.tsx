import type { Metadata } from 'next'
import { getComboBySlug } from '@/lib/services/combos_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ComboPurchasePanel from '@/components/combos/ComboPurchasePanel'
import Accordion from '@/components/ui/Accordion'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import type { TshirtImage } from '@/types/database'

type ComboPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ComboPageProps): Promise<Metadata> {
  const { slug } = await params
  const combo = await getComboBySlug(slug)

  return {
    title: combo.meta_title || combo.name,
    description: combo.meta_description || combo.description || `${combo.name} — Madcarmo`,
  }
}

// Ruta propia (NO /producto/[slug] ni /gorras/[slug]): mismo criterio que
// app/gorras/[slug]/page.tsx (slugs únicos por tabla, sin UNIQUE compartido
// entre las tres). Server Component, sin panel de compra: Combos todavía no
// participa del carrito/checkout en este alcance (ver contexto en
// lib/actions/admin_combos_actions.ts) — la ficha es informativa, muestra
// qué productos incluye el Combo (nombre + cantidad, resueltos desde
// combo_tshirt_items/combo_cap_items) y sus tallas disponibles.
export default async function ComboPage({ params }: ComboPageProps) {
  const { slug } = await params
  const combo = await getComboBySlug(slug)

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

        <div className="bg-gray-50 dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-4">
          <h2 className="font-semibold">Este combo incluye</h2>

          {combo.combo_tshirt_items.length > 0 && (
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2">Camisetas</p>
              <ul className="flex flex-col gap-1">
                {combo.combo_tshirt_items.map((item) => (
                  <li key={item.id} className="text-sm">
                    {item.quantity > 1 && <span className="font-semibold">{item.quantity}× </span>}
                    {item.tshirt.name}
                    <span className="text-gray-400 dark:text-gray-500"> ({item.tshirt.reference})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {combo.combo_cap_items.length > 0 && (
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2">Gorras</p>
              <ul className="flex flex-col gap-1">
                {combo.combo_cap_items.map((item) => (
                  <li key={item.id} className="text-sm">
                    {item.quantity > 1 && <span className="font-semibold">{item.quantity}× </span>}
                    {item.cap.name}
                    <span className="text-gray-400 dark:text-gray-500"> ({item.cap.reference})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <ComboPurchasePanel
          comboId={combo.id}
          slug={combo.slug}
          name={combo.name}
          reference={combo.reference}
          price={combo.price}
          image={combo.combo_images[0]?.url ?? '/images/placeholder-product.png'}
          sizes={combo.sizes}
        />

        {combo.description && (
          <Accordion title="Detalles del producto">
            {combo.description}
          </Accordion>
        )}
      </div>

    </div>
  )
}
