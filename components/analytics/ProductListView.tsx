'use client'

import { useEffect, useRef } from 'react'
import { pushViewItemList, type Ga4ListItem } from '@/lib/analytics/ga4_dataclayer'

type ProductListViewProps = {
  listId: string
  listName: string
  items: Ga4ListItem[]
}

// Emisor de view_item_list. No renderiza nada: se monta junto a una grilla
// (ver ProductGrid/CapGrid/ComboGrid, Home, Sale, recomendados) y dispara el
// evento cuando esa lista está realmente a la vista del usuario.
//
// Deduplicación: la "exposición" se identifica por listId + los item_id
// exactos mostrados, en orden. Un re-render de React con los mismos
// productos NO vuelve a emitir; un cambio real del conjunto (filtro,
// búsqueda, paginación, navegación) SÍ cuenta como exposición nueva. Volver
// a montar el componente (nueva navegación al Home, p. ej.) también.
export default function ProductListView({ listId, listName, items }: ProductListViewProps) {
  const lastFiredKeyRef = useRef<string | null>(null)
  const key = items.length === 0 ? '' : `${listId}::${items.map((item) => item.item_id).join(',')}`

  useEffect(() => {
    if (key === '') return
    if (lastFiredKeyRef.current === key) return
    lastFiredKeyRef.current = key
    pushViewItemList({ listId, listName, items })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `items`/`listName` son el contenido de la exposición ya identificada por `key`; re-emitir solo cuando `key` cambia.
  }, [key])

  return null
}
