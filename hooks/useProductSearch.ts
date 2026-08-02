'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SearchProduct, SearchResult } from '@/lib/services/search_service'

const DEBOUNCE_MS = 300
// Debounce corto para el hover sobre sugerencias: no hace falta esperar
// 300ms (se sentiría lento), pero sí frenar un barrido rápido del mouse
// sobre varias sugerencias seguidas para no disparar una consulta por cada
// una — solo se consulta la sugerencia donde el mouse se detiene.
const HOVER_DEBOUNCE_MS = 120
const MIN_QUERY_LENGTH = 2

async function fetchSearch(term: string, signal: AbortSignal): Promise<SearchResult> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal })
  if (!res.ok) throw new Error('search request failed')
  return res.json()
}

export function useProductSearch() {
  const [query, setQueryState] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [products, setProducts] = useState<SearchProduct[]>([])
  // Texto al que corresponden los `products` mostrados ahora mismo: el
  // término tipeado, o la sugerencia sobre la que se hizo hover/click.
  const [activeLabel, setActiveLabel] = useState('')
  const [loading, setLoading] = useState(false)
  // El panel solo se considera "abierto" si hay texto Y el usuario no lo
  // cerró explícitamente (click afuera, Escape, submit) — se deriva en cada
  // render en vez de sincronizarse con un efecto (ver isOpen más abajo).
  const [userClosed, setUserClosed] = useState(false)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  // Evita que una respuesta que llega tarde (petición vieja) pise el
  // resultado de una petición más nueva — se compara contra el id vigente
  // cuando la respuesta llega, no solo se cancela la anterior.
  const requestIdRef = useRef(0)
  // selectSuggestion ya dispara su propia búsqueda inmediata; evita que el
  // efecto de abajo dispare una segunda búsqueda redundante 300ms después
  // por el cambio de `query` que ese mismo click produce.
  const skipNextDebounceRef = useRef(false)

  const isOpen = query.trim().length > 0 && !userClosed

  const runSearch = useCallback(async (term: string, label: string, { keepSuggestions = false } = {}) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const requestId = ++requestIdRef.current

    setLoading(true)
    try {
      const result = await fetchSearch(term, controller.signal)
      if (requestId !== requestIdRef.current) return

      setProducts(result.products)
      setActiveLabel(label)
      if (!keepSuggestions) setSuggestions(result.suggestions)
    } catch (error) {
      if ((error as Error).name === 'AbortError') return
      if (requestId !== requestIdRef.current) return
      setProducts([])
      if (!keepSuggestions) setSuggestions([])
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [])

  // Programa (con debounce) la búsqueda principal cada vez que cambia el
  // término tipeado. Un timer es un sistema externo legítimo para
  // sincronizar con un efecto; el `setState` real ocurre más tarde, dentro
  // del callback async de runSearch — nunca de forma síncrona acá, así que
  // no dispara renders en cascada.
  useEffect(() => {
    const term = query.trim()

    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)

    if (term.length < MIN_QUERY_LENGTH) {
      // Vacío o muy corto: no hay nada que consultar. Si había una petición
      // en curso, se cancela (su propio catch/finally limpia `loading`).
      abortRef.current?.abort()
      return
    }

    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false
      return
    }

    debounceRef.current = setTimeout(() => runSearch(term, term), DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query, runSearch])

  const setQuery = useCallback((value: string) => {
    setUserClosed(false)
    setQueryState(value)
  }, [])

  // Hover sobre una sugerencia: solo actualiza la columna de productos,
  // conservando la lista de sugerencias ya cargada.
  const hoverSuggestion = useCallback((suggestion: string) => {
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)
    hoverDebounceRef.current = setTimeout(() => {
      runSearch(suggestion, suggestion, { keepSuggestions: true })
    }, HOVER_DEBOUNCE_MS)
  }, [runSearch])

  // Click en una sugerencia: el input toma ese valor y el panel muestra de
  // inmediato (sin esperar el debounce) los productos correspondientes.
  const selectSuggestion = useCallback((suggestion: string) => {
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)
    skipNextDebounceRef.current = true
    setUserClosed(false)
    setQueryState(suggestion)
    runSearch(suggestion, suggestion)
  }, [runSearch])

  const close = useCallback(() => {
    abortRef.current?.abort()
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)
    setUserClosed(true)
  }, [])

  const open = useCallback(() => {
    setUserClosed(false)
  }, [])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)
    setQueryState('')
    setSuggestions([])
    setProducts([])
    setActiveLabel('')
    setUserClosed(false)
  }, [])

  // Limpieza al desmontar: cancela cualquier petición o timer pendiente.
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current)
    }
  }, [])

  return {
    query,
    setQuery,
    suggestions,
    products,
    activeLabel,
    loading,
    isOpen,
    minQueryLength: MIN_QUERY_LENGTH,
    hoverSuggestion,
    selectSuggestion,
    close,
    open,
    reset,
  }
}
