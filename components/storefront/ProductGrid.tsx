import ProductCard from '@/components/ui/ProductCard'
import type { Promotion, Tshirt } from '@/types/database'

type ProductGridProps = {
  products: Tshirt[]
  promotionsByProduct: Map<string, Promotion[]>
  emptyMessage: string
  preloadCount?: number
}

// Grid de resultados reutilizado por los listados de género (/hombre,
// /mujer, /ninos, /unisex) y por /buscar — mismo layout y misma tarjeta
// (ProductCard) en los dos casos, sin duplicar este bloque en cada página.
export default function ProductGrid({ products, promotionsByProduct, emptyMessage, preloadCount = 4 }: ProductGridProps) {
  if (products.length === 0) {
    return <div className="text-gray-400 dark:text-gray-500 py-16 text-center">{emptyMessage}</div>
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          id={product.id}
          slug={product.slug}
          name={product.name}
          reference={product.reference}
          image={product.image[0]?.url ?? '/images/placeholder-product.png'}
          price={product.price}
          variants={product.tshirt_variants ?? []}
          promotions={promotionsByProduct.get(product.id) ?? []}
          preload={index < preloadCount}
        />
      ))}
    </div>
  )
}
