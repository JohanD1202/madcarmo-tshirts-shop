import Image from 'next/image'
import Link from 'next/link'

const banners = [
  {
    src: '/images/banner4.png',
    alt: 'Hombre',
    title: 'Hombre',
    href: '/Hombre',
  },
  {
    src: '/images/banner5.png',
    alt: 'Mujer',
    title: 'Mujer',
    href: '/Mujer',
  },
]

export default function HeroSection() {
  return (
    <section className="w-full h-[90vh] overflow-hidden">

      {/* 🔹 Grid */}
      <div className="grid grid-cols-2 h-full">

        {banners.map((banner, index) => (
          <div
            key={index}
            className="relative overflow-hidden group"
          >

            {/* 🔥 Imagen */}
            <Image
              src={banner.src}
              alt={banner.alt}
              fill
              priority
              className="
                object-cover
                transition-transform
                duration-[700ms]
                group-hover:scale-105
              "
            />

            {/* 🔥 Overlay individual */}
            <div className="absolute inset-0 bg-black/20 flex items-end justify-center pb-10">

                <Link
                  href={banner.href}
                  className="
                    bg-white
                    text-black
                    px-8
                    py-3
                    text-sm
                    tracking-[0.2em]
                    uppercase
                    hover:bg-gray-200
                    transition
                  "
                >
                  Ver estilos
                </Link>

            </div>

          </div>
        ))}

      </div>

    </section>
  )
}