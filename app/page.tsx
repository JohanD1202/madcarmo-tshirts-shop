import HeroSection from '@/components/home/HeroSection'
import ProductCard from '@/components/ui/ProductCard'
import { getPublicTshirtsPage } from '@/lib/services/tshirts_service'

export default async function Home() {
  const { items: products } = await getPublicTshirtsPage()

  return (
    <main className="w-full">

      {/* 🔥 HERO */}
      <HeroSection />

      {/* 🔥 PRODUCTOS */}
      <section className="max-w-7xl mx-auto px-6 py-16">

        {/* 🔹 Título */}
        <div className="mb-10">
          <h2 className="text-4xl font-semibold tracking-wide">
            Más vendidos
          </h2>

          <p className="text-gray-500 mt-2">
            Oversized streetwear para todos los estilos
          </p>
        </div>

        {/* 🔥 Grid productos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">

          {products.map((product) => (
            <ProductCard
              key={product.id}
              slug={product.slug}
              image={product.image[0]?.url || '/images/banner3.png'}
              name={product.name}
              price={product.price}
              variants={product.tshirt_variants ?? []}
            />
          ))}

        </div>

      </section>

    </main>
  )
}
