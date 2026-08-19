import Image from 'next/image'

type ProductCardImageProps = {
  image: string
  secondaryImage: string
  alt: string
  preload?: boolean
  // true mientras el mouse está sobre la tarjeta — controla el crossfade.
  // Mismo booleano (`showOverlay`) que ProductCard/CapCard ya usan para el
  // panel de compra rápida, reutilizado acá en vez de agregar un segundo
  // estado de hover redundante.
  active: boolean
}

// Imagen de tarjeta de producto compartida por ProductCard/CapCard/ComboCard
// (Home, /hombre, /sale, /gorras, /combos, buscador): estado normal muestra
// la imagen principal, hover hace crossfade a la secundaria — reemplaza el
// zoom anterior (scale-110 sobre la imagen principal). Dos <Image> apiladas
// en vez de cambiar el `src` de una sola: cambiar `src` directo no anima
// (Next/Image lo trata como una imagen nueva), y precargar ambas evita el
// parpadeo en el primer hover.
export default function ProductCardImage({ image, secondaryImage, alt, preload = false, active }: ProductCardImageProps) {
  return (
    <>
      <Image
        src={image}
        alt={alt}
        fill
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
        quality={90}
        preload={preload}
        className={`object-cover transition-opacity duration-500 ${active ? 'opacity-0' : 'opacity-100'}`}
      />
      <Image
        src={secondaryImage}
        alt={alt}
        fill
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
        quality={90}
        className={`object-cover transition-opacity duration-500 ${active ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  )
}
