import Link from 'next/link'
import type { Category } from '@/types/database'

type CategoryFilterBarProps = {
  basePath: string
  categories: Category[]
  selectedSlug?: string
}

// Filtro por categoría vía searchParams, sin navegar a otra página: cada
// pill es un <Link> a la misma ruta con ?categoria=slug, resuelto en el
// Server Component de la página — sin JS de cliente ni useSearchParams.
export default function CategoryFilterBar({ basePath, categories, selectedSlug }: CategoryFilterBarProps) {
  if (categories.length === 0) return null

  return (
    <div className="flex items-center gap-3 overflow-x-auto py-4">
      <Link
        href={basePath}
        className={`shrink-0 px-4 py-2 rounded-full text-sm border transition ${
          !selectedSlug ? 'bg-black text-white border-black' : 'border-gray-300 hover:border-black'
        }`}
      >
        Todas
      </Link>

      {categories.map((category) => (
        <Link
          key={category.id}
          href={`${basePath}?categoria=${category.slug}`}
          className={`shrink-0 px-4 py-2 rounded-full text-sm border transition ${
            selectedSlug === category.slug ? 'bg-black text-white border-black' : 'border-gray-300 hover:border-black'
          }`}
        >
          {category.name}
        </Link>
      ))}
    </div>
  )
}
