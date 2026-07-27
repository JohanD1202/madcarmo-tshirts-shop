import type { Metadata } from 'next'
import { getTshirtBySlug } from '@/lib/services/tshirts_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ProductPurchasePanel from '@/components/tshirts/ProductPurchasePanel'
import Accordion from '@/components/ui/Accordion'

type ProductoPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ProductoPageProps): Promise<Metadata> {
  const { slug } = await params
  const product = await getTshirtBySlug(slug)

  return {
    title: product.name,
    description: product.description || `${product.name} — Madcarmo`,
  }
}

export default async function ProductoPage({ params }: ProductoPageProps) {
  const { slug } = await params
  const product = await getTshirtBySlug(slug)

  return (
    <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-2 gap-12">

      <ProductGallery images={product.image} name={product.name} />

      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold">{product.name}</h1>
          <p className="text-xl text-gray-600 mt-3">
            ${product.price.toLocaleString('es-CO')}
          </p>
        </div>

        <ProductPurchasePanel
          tshirtId={product.id}
          name={product.name}
          price={product.price}
          image={product.image[0]?.url ?? '/images/banner3.png'}
          variants={product.tshirt_variants ?? []}
        />

        {product.description && (
          <Accordion title="Información del producto">
            {product.description}
          </Accordion>
        )}
      </div>

    </div>
  )
}
