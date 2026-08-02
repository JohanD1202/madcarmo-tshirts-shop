'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { useProductSearch } from '@/hooks/useProductSearch'
import SearchPanel from './SearchPanel'

export default function SearchBar() {
  const router = useRouter()
  const containerRef = useRef<HTMLDivElement>(null)
  // Independiente del `isOpen` del hook (que solo se activa con texto): en
  // mobile el buscador se abre a pantalla completa desde un botón, antes de
  // que exista ningún texto que buscar.
  const [mobileOpen, setMobileOpen] = useState(false)

  const {
    query,
    setQuery,
    suggestions,
    products,
    activeLabel,
    loading,
    isOpen,
    minQueryLength,
    hoverSuggestion,
    selectSuggestion,
    close,
    open,
  } = useProductSearch()

  const panelOpen = isOpen || mobileOpen

  function handleClose() {
    close()
    setMobileOpen(false)
  }

  function handleSubmit() {
    const term = query.trim()
    if (term.length === 0) return
    handleClose()
    router.push(`/buscar?q=${encodeURIComponent(term)}`)
  }

  // Cierra el panel al hacer click fuera del buscador.
  useEffect(() => {
    if (!panelOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        handleClose()
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen])

  // Cierra el panel con Escape.
  useEffect(() => {
    if (!panelOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') handleClose()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen])

  return (
    <div ref={containerRef} className="relative">
      {/* Desktop / tablet: input visible en el header */}
      <div className="relative hidden md:block">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={open}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          placeholder="¿Qué estás buscando?"
          aria-label="Buscar productos"
          className="w-40 lg:w-64 border border-gray-200 rounded-full py-2 pl-4 pr-9 text-sm outline-none focus:border-black transition"
        />
        <button
          type="button"
          aria-label="Buscar"
          onClick={handleSubmit}
          className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-gray-100 transition"
        >
          <Search size={16} />
        </button>
      </div>

      {/* Mobile: botón que abre el buscador a pantalla completa */}
      <button
        type="button"
        aria-label="Buscar"
        onClick={() => setMobileOpen(true)}
        className="md:hidden hover:bg-gray-200 p-2 rounded inline-flex"
      >
        <Search size={22} />
      </button>

      {panelOpen && (
        <SearchPanel
          query={query}
          onQueryChange={setQuery}
          suggestions={suggestions}
          products={products}
          activeLabel={activeLabel}
          loading={loading}
          minQueryLength={minQueryLength}
          onHoverSuggestion={hoverSuggestion}
          onSelectSuggestion={selectSuggestion}
          onSubmit={handleSubmit}
          onClose={handleClose}
        />
      )}
    </div>
  )
}
