'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign } from '@/types/database'
import { getColorValue } from '@/lib/constants/color_map'
import { getCampaignCountdownText } from '@/lib/utils/campaign_status'
import { getCampaignCountdown, formatCampaignCountdown, type CampaignCountdown } from '@/lib/utils/campaign_countdown'
import { DEFAULT_COUNTDOWN_BG_COLOR, DEFAULT_COUNTDOWN_TEXT_COLOR } from '@/lib/constants/campaign_theme'
import { getCurrentNightSaleWindowEnd } from '@/lib/utils/night_sale'

type CampaignCountdownBarProps = {
  campaign: Campaign
}

// Reemplaza la barra superior por defecto del Header mientras hay una
// campaña activa (ver Header.tsx). El contador se calcula en el cliente
// contra el instante real de campaign.ends_at (ver campaign_countdown.ts) —
// nunca en el primer render, para no desincronizar el HTML de servidor y
// cliente (el servidor no tiene forma de saber los segundos exactos en el
// momento en que el navegador hidrata). Antes de montar, se muestra un
// placeholder del mismo alto/color pero sin el texto que depende del reloj.
export default function CampaignCountdownBar({ campaign }: CampaignCountdownBarProps) {
  const router = useRouter()
  const [countdown, setCountdown] = useState<CampaignCountdown | null>(null)

  useEffect(() => {
    // Night Sale nunca cuenta hasta campaign.ends_at directamente — ese
    // valor es el fin del rango EXTERIOR completo (última ventana), no el
    // de la ventana nocturna en curso (ver lib/utils/night_sale.ts). Para
    // cualquier otro tipo, el objetivo sigue siendo el ends_at fijo de
    // siempre.
    const tick = () => {
      const nowIso = new Date().toISOString()
      const targetIso =
        campaign.campaign_type === 'night_sale' ? getCurrentNightSaleWindowEnd(nowIso) : campaign.ends_at
      // campaign.ends_at es NULL para "normal" (ver Campaign en
      // types/database.ts) — Header.tsx nunca debería montar este
      // componente para ese tipo (ver activeCampaign.campaign_type !==
      // 'normal'), pero se trata como "sin contador" acá también por si
      // acaso, en vez de romper con una fecha inválida.
      setCountdown(targetIso ? getCampaignCountdown(targetIso) : { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true })
    }
    tick()
    const intervalId = setInterval(tick, 1000)
    return () => clearInterval(intervalId)
  }, [campaign.ends_at, campaign.campaign_type])

  // La campaña terminó (según el reloj del navegador): le pide al Server
  // Component (layout.tsx) que vuelva a resolver la campaña activa real
  // (otra si la hay, o ninguna) — mismo patrón de refresh ya usado en
  // CampaignList.tsx. Reintenta cada 3s en vez de una sola vez: si el reloj
  // del servidor va unos segundos por detrás (desfase normal entre
  // navegador y servidor), el primer refresh podría devolver la misma
  // campaña "todavía activa" — sin el reintento, la barra quedaría vacía
  // indefinidamente en vez de resolverse en cuanto el servidor también
  // considere que terminó. Se detiene solo cuando el componente recibe
  // props nuevas (otra campaña, o ninguna — Header deja de renderizarlo).
  useEffect(() => {
    if (!countdown?.ended) return

    router.refresh()
    const intervalId = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(intervalId)
  }, [countdown?.ended, router])

  const bgHex = getColorValue(campaign.countdown_bg_color ?? DEFAULT_COUNTDOWN_BG_COLOR)
  const textHex = getColorValue(campaign.countdown_text_color ?? DEFAULT_COUNTDOWN_TEXT_COLOR)

  if (!countdown || countdown.ended) {
    return <div className="w-full h-[40px]" style={{ backgroundColor: bgHex }} />
  }

  return (
    <div
      className="w-full min-h-[40px] flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-xs sm:text-sm font-medium tracking-wide px-4 py-1.5 text-center"
      style={{ backgroundColor: bgHex, color: textHex }}
    >
      <span className="min-w-0 max-w-full truncate">{getCampaignCountdownText(campaign)}</span>
      <span className="whitespace-nowrap">{formatCampaignCountdown(countdown)}</span>
    </div>
  )
}
