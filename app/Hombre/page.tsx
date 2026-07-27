import ProductCard from "@/components/ui/ProductCard";
import { getPublicTshirtsPage } from "@/lib/services/tshirts_service";

export default async function HombrePage() {

  const { items: products } = await getPublicTshirtsPage({ gender: 'hombre' })

  return (
    <div className="pl-10">
      <h1 className="text-4xl">Ropa para hombre</h1>
      <p className="text-gray-700 mt-2">
        En esta temporada, se destaca por sus cortes modernos que garantizan un estilo auténtico en todo momento. Piezas únicas, donde la moda y el estilo son protagonistas.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5">

        {products.map((product) => (
          <ProductCard
            key={product.id}
            slug={product.slug}
            name={product.name}
            image={product.image[0]?.url ?? '/images/banner3.png'}
            price={product.price}
            variants={product.tshirt_variants ?? []}
          />
        ))}

      </div>
    </div>


  )
}
