import { notFound } from 'next/navigation'
import { getTshirt } from '@/lib/services/tshirts_service'
import ProductGallery from '@/components/tshirts/ProductGallery'
import ProductPurchasePanel from '@/components/tshirts/ProductPurchasePanel'

export default async function ProductoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const product = await getTshirt(id)

  if (!product) notFound()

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

        {product.description && (
          <p className="text-gray-700 leading-relaxed">
            {product.description}
          </p>
        )}

        <ProductPurchasePanel variants={product.tshirt_variants ?? []} />
      </div>

    </div>
  )
}
