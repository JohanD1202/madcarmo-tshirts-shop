import { notFound } from 'next/navigation'
import Image from 'next/image'
import { getTshirt } from '@/lib/services/tshirts_service'

export default async function ProductoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const product = await getTshirt(id)

  if (!product) notFound()

  return (
    <div className="max-w-5xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-2 gap-12">

      <div className="relative w-full h-[500px] rounded-2xl overflow-hidden bg-gray-100">
        <Image
          src={product.image[0]?.url ?? '/images/banner3.png'}
          alt={product.name}
          fill
          className="object-cover"
        />
      </div>

      <div>
        <h1 className="text-3xl font-semibold">{product.name}</h1>
        <p className="text-xl text-gray-600 mt-3">
          ${product.price.toLocaleString('es-CO')}
        </p>

        {product.description && (
          <p className="text-gray-700 mt-6 leading-relaxed">
            {product.description}
          </p>
        )}
      </div>

    </div>
  )
}
