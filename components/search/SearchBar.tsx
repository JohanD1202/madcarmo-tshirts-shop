'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { useProductSearch } from '@/hooks/useProductSearch'
import SearchPanel from './SearchPanel'

export default function SearchBar() {
  const router = useRouter()
  // Ya no es `position: relative` a propósito: así el panel (ver
  // SearchPanel) puede anclarse al contenedor del navbar completo en
  // Header.tsx (position: relative, ancho completo) en vez de a este div
  // angosto, y queda centrado respecto a la página en vez de pegado al
  // input — ver containerRef solo se usa para detectar clicks afuera.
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
    close,
    open,
  } = useProductSearch()

  const panelOpen = isOpen || mobileOpen

  function handleClose() {
    close()
    setMobileOpen(false)
  }

  function goToResults(term: string) {
    const trimmed = term.trim()
    if (trimmed.length === 0) return
    handleClose()
    router.push(`/buscar?q=${encodeURIComponent(trimmed)}`)
  }

  function handleSubmit() {
    goToResults(query)
  }

  // Click en una sugerencia: refleja el valor en el input y navega directo
  // a la página de resultados (a diferencia del hover, que solo previsualiza
  // productos sin salir del panel).
  function handleSuggestionClick(suggestion: string) {
    setQuery(suggestion)
    goToResults(suggestion)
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
    <div ref={containerRef}>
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
          className="w-32 lg:w-56 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-full py-2 pl-4 pr-9 text-sm outline-none focus:border-black dark:focus:border-gray-400 transition"
        />
        <button
          type="button"
          aria-label="Buscar"
          onClick={handleSubmit}
          className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition"
        >
          <Search size={22} />
        </button>
      </div>

      {/* Mobile: botón que abre el buscador a pantalla completa — tamaño
          compacto (p-1.5 + 20px) para convivir con el resto de íconos del
          navbar móvil (ver requisito "Fase Responsive" en Header.tsx). */}
      <button
        type="button"
        aria-label="Buscar"
        onClick={() => setMobileOpen(true)}
        className="md:hidden hover:bg-gray-200 dark:hover:bg-gray-800 p-1.5 rounded-full inline-flex"
      >
        <Search size={20} />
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
          onSelectSuggestion={handleSuggestionClick}
          onSubmit={handleSubmit}
          onClose={handleClose}
        />
      )}
    </div>
  )
}
