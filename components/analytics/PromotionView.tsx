'use client'

import { useEffect, useRef } from 'react'
import { pushViewPromotion, type Ga4Promotion } from '@/lib/analytics/ga4_dataclayer'

type PromotionViewProps = Ga4Promotion

// Emisor de view_promotion. No renderiza nada: se monta junto a un creative
// promocional realmente mostrado (hoy: el Hero de la campaña vigente en el
// Home). NO se usa para "productos con descuento" — eso es view_item_list.
//
// Deduplicación: la promoción se identifica por promotion_id + creative_slot,
// así que un re-render no vuelve a emitir; volver a entrar a la página que lo
// contiene (nuevo montaje) sí cuenta como exposición nueva.
export default function PromotionView(props: PromotionViewProps) {
  const lastFiredKeyRef = useRef<string | null>(null)
  const key = `${props.promotion_id}::${props.creative_slot ?? ''}`

  useEffect(() => {
    if (lastFiredKeyRef.current === key) return
    lastFiredKeyRef.current = key
    pushViewPromotion(props)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la identidad real del creative es promotion_id + creative_slot (= `key`); el resto de `props` es contenido del mismo creative.
  }, [key])

  return null
}
