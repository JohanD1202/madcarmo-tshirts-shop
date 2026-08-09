'use client'

import { useState } from 'react'
import Image from 'next/image'
import type { TshirtImage } from '@/types/database'

type ProductGalleryProps = {
  images: TshirtImage[]
  name: string
}

const FALLBACK_IMAGE: TshirtImage = { id: 'fallback', tshirt_id: '', url: '/images/placeholder-product.png', sequence: 0 }

export default function ProductGallery({ images, name }: ProductGalleryProps) {
  const uniqueImages = Array.from(
    new Map(images.map((image) => [image.url, image])).values()
  )

  const gallery = uniqueImages.length > 0
    ? uniqueImages.sort((a, b) => a.sequence - b.sequence)
    : [FALLBACK_IMAGE]

  const [activeIndex, setActiveIndex] = useState(0)

  return (
    <div>
      <div className="relative w-full h-[380px] md:h-[500px] rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800">
        <Image
          src={gallery[activeIndex].url}
          alt={name}
          fill
          preload
          sizes="(max-width: 768px) 100vw, 50vw"
          quality={90}
          className="object-cover"
        />
      </div>

      {gallery.length > 1 && (
        <div className="flex gap-3 mt-4 overflow-x-auto">
          {gallery.map((image, index) => (
            <button
              key={`${image.sequence}-${index}`}
              onClick={() => setActiveIndex(index)}
              className={`
                relative w-20 h-20 shrink-0 rounded-xl overflow-hidden border-2 transition
                ${index === activeIndex ? 'border-black dark:border-gray-100' : 'border-transparent'}
              `}
            >
              <Image
                src={image.url}
                alt={`${name} ${index + 1}`}
                fill
                sizes="80px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
