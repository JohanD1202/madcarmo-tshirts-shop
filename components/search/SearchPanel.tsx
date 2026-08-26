'use client'

import Link from 'next/link'
import { Search, X } from 'lucide-react'
import ProductCard from '@/components/ui/ProductCard'
import SearchSuggestions from './SearchSuggestions'
import type { SearchProduct } from '@/lib/services/search_service'

type SearchPanelProps = {
  query: string
  onQueryChange: (value: string) => void
  suggestions: string[]
  products: SearchProduct[]
  activeLabel: string
  loading: boolean
  minQueryLength: number
  onHoverSuggestion: (suggestion: string) => void
  onSelectSuggestion: (suggestion: string) => void
  onSubmit: () => void
  onClose: () => void
}

function ProductsGrid({ products }: { products: SearchProduct[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
      {products.map((product) => (
        // `zoom` (no `transform: scale`) porque ProductCard tiene alto de
        // imagen fijo en px (h-[420px]) — con zoom, el tamaño reservado en el
        // grid encoge junto con el render, así varias tarjetas caben cómodas
        // sin dejar huecos ni deformar el aspect ratio. Sigue siendo
        // exactamente el mismo componente, con toda su lógica intacta.
        <div key={product.id} className="[zoom:0.72]">
          <ProductCard
            id={product.id}
            slug={product.slug}
            image={product.image[0]?.url || '/images/placeholder-product.png'}
            secondaryImage={product.image[1]?.url || product.image[0]?.url || '/images/placeholder-product.png'}
            name={product.name}
            reference={product.reference}
            price={product.price}
            variants={product.tshirt_variants ?? []}
            promotions={product.promotions}
          />
        </div>
      ))}
    </div>
  )
}

function ResultsBody({
  suggestions,
  products,
  activeLabel,
  loading,
  minQueryLength,
  query,
  onHoverSuggestion,
  onSelectSuggestion,
  onSubmit,
  onProductClick,
}: Pick<
  SearchPanelProps,
  'suggestions' | 'products' | 'activeLabel' | 'loading' | 'minQueryLength' | 'query' | 'onHoverSuggestion' | 'onSelectSuggestion' | 'onSubmit'
> & { onProductClick: () => void }) {
  if (query.trim().length < minQueryLength) {
    return (
      <p className="px-4 py-8 text-sm text-gray-400 dark:text-gray-500 text-center">
        Escribe al menos {minQueryLength} caracteres para buscar
      </p>
    )
  }

  return (
    <div className="grid md:grid-cols-[30%_70%] md:divide-x md:divide-gray-100 divide-y md:divide-y-0 divide-gray-100 dark:divide-gray-800">
      <SearchSuggestions
        suggestions={suggestions}
        activeSuggestion={activeLabel}
        loading={loading}
        onHover={onHoverSuggestion}
        onSelect={onSelectSuggestion}
      />

      <div className="flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 truncate">
            {activeLabel ? `Resultados para: ${activeLabel}` : 'Resultados'}
          </h3>

          {/* Mismo comportamiento que Enter/lupa: usa el texto tipeado
              (onSubmit), no `activeLabel` (que puede venir de un hover
              sobre una sugerencia) — no depende de haber seleccionado
              ninguna sugerencia. */}
          <button
            type="button"
            onClick={onSubmit}
            className="shrink-0 text-xs font-medium text-black dark:text-gray-100 underline hover:text-gray-600 dark:hover:text-gray-400 transition"
          >
            Ver todos los productos
          </button>
        </div>

        {/* Clicks en una tarjeta (Link) burbujean hasta acá y cierran el
            panel — sin interferir con la navegación del Link. */}
        <div className="px-4 pb-4 overflow-y-auto" onClick={onProductClick}>
          {products.length === 0 ? (
            <p className="py-8 text-sm text-gray-400 dark:text-gray-500 text-center">
              {loading ? 'Buscando…' : 'No se encontraron productos'}
            </p>
          ) : (
            <ProductsGrid products={products} />
          )}
        </div>
      </div>
    </div>
  )
}

export default function SearchPanel({
  query,
  onQueryChange,
  suggestions,
  products,
  activeLabel,
  loading,
  minQueryLength,
  onHoverSuggestion,
  onSelectSuggestion,
  onSubmit,
  onClose,
}: SearchPanelProps) {
  return (
    <div
      role="dialog"
      aria-label="Resultados de búsqueda"
      // Ancla en `position: absolute` respecto al navbar (contenedor
      // `relative` de ancho completo en Header.tsx, no al input) para que el
      // panel quede centrado frente al contenido de la página en vez de
      // pegado a la esquina donde vive el input — ver comentario en
      // SearchBar.tsx sobre por qué containerRef ya no es `relative`.
      className="
        fixed inset-0 z-[120] bg-white dark:bg-gray-900 flex flex-col
        md:absolute md:inset-auto md:top-full md:left-1/2 md:-translate-x-1/2 md:mt-2
        md:w-[min(1040px,92vw)] md:max-h-[75vh] md:rounded-2xl md:shadow-2xl
        md:border md:border-gray-100 md:dark:border-gray-800 md:flex-none
      "
    >
      {/* Cabecera solo mobile: experiencia de búsqueda a pantalla completa
          dedicada (ver requisito "Buscador móvil" de la Fase Responsive) —
          el logo se mantiene visible arriba (fila 1) para que el usuario no
          pierda el contexto de marca al salir del navbar normal; el input +
          cerrar viven en su propia fila (fila 2), igual que antes. */}
      <div className="border-b border-gray-100 dark:border-gray-800 md:hidden shrink-0">
        <div className="relative flex items-center justify-center px-4 pt-4">
          <Link href="/" onClick={onClose} className="text-lg font-semibold tracking-wide" style={{ fontFamily: 'Fredoka' }}>
            Madcarmo
          </Link>
          <button
            type="button"
            aria-label="Cerrar búsqueda"
            onClick={onClose}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <X size={20} />
          </button>
        </div>
        <div className="p-4">
          <div className="relative">
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
              placeholder="¿Qué estás buscando?"
              className="w-full border border-gray-200 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-full py-2.5 pl-4 pr-10 text-sm outline-none focus:border-black dark:focus:border-gray-400 transition"
            />
            <button
              type="button"
              aria-label="Buscar"
              onClick={onSubmit}
              className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition"
            >
              <Search size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto md:overflow-hidden md:flex md:flex-col">
        <ResultsBody
          suggestions={suggestions}
          products={products}
          activeLabel={activeLabel}
          loading={loading}
          minQueryLength={minQueryLength}
          query={query}
          onHoverSuggestion={onHoverSuggestion}
          onSelectSuggestion={onSelectSuggestion}
          onSubmit={onSubmit}
          onProductClick={onClose}
        />
      </div>
    </div>
  )
}
