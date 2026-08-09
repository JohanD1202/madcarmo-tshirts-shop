import type { CampaignType } from '@/types/database'

// Configuración centralizada de "qué se ve automáticamente según el tipo de
// campaña" — la pieza que evita repetir `if campaignType === 'navidad'...`
// por todo el proyecto (ver Header.tsx, que solo hace
// CAMPAIGN_TYPE_DECORATION[campaign.campaign_type]). Agregar un nuevo tipo
// de campaña en el futuro solo debería tocar este archivo (más
// CAMPAIGN_TYPE_OPTIONS en campaign_types.ts).
//
// Deliberadamente NO editable desde el admin en esta etapa (ver alcance en
// AGENTS.md de la tarea): la decoración es siempre la misma para un mismo
// campaign_type.
export type CampaignDecorationImage = {
  src: string
  // Dimensiones intrínsecas reales del archivo en public/images — next/image
  // las necesita para inferir el aspect ratio (ver Header.tsx, que renderiza
  // a una altura fija y ancho automático). No determinan el tamaño
  // renderizado, solo evitan que la imagen se deforme.
  width: number
  height: number
}

export type CampaignDecoration = {
  // Imagen #1 — a la izquierda, muy cerca del logo. null = sin decoración
  // izquierda para este tipo (Header.tsx no reserva espacio vacío).
  left: CampaignDecorationImage | null
  // Imagen #2 — en el espacio entre el logo y el buscador. null = sin
  // decoración derecha.
  right: CampaignDecorationImage | null
}

export const CAMPAIGN_TYPE_DECORATION: Record<CampaignType, CampaignDecoration> = {
  halloween: {
    left: { src: '/images/halloween/bat.png', width: 662, height: 662 },
    right: { src: '/images/halloween/pumpkin.png', width: 364, height: 364 },
  },
  navidad: {
    left: { src: '/images/christmas/espheres.png', width: 1300, height: 1300 },
    right: { src: '/images/christmas/tree.png', width: 740, height: 740 },
  },
  // Año Viejo y Año Nuevo comparten la imagen #2 (new_year.jpg) a propósito
  // — son campañas distintas, ver AGENTS.md de la tarea — pero cada una
  // tiene su propia imagen #1.
  ano_viejo: {
    left: { src: '/images/new_years_eve/fireworks.png', width: 360, height: 360 },
    right: { src: '/images/new_year/new_year.jpg', width: 1633, height: 980 },
  },
  ano_nuevo: {
    left: { src: '/images/new_years_eve/cheers.png', width: 800, height: 800 },
    right: { src: '/images/new_year/new_year.jpg', width: 1633, height: 980 },
  },
  reyes_magos: {
    left: null,
    right: { src: '/images/three_wise_men/three_wise_men.png', width: 740, height: 740 },
  },
  san_valentin: {
    left: { src: '/images/valentines_day/kiss.png', width: 360, height: 360 },
    right: { src: '/images/valentines_day/heart.png', width: 626, height: 626 },
  },
  semana_santa: {
    left: { src: '/images/easter_week/pigeon.png', width: 360, height: 360 },
    right: { src: '/images/easter_week/eggs.png', width: 360, height: 360 },
  },
  dia_de_la_madre: {
    left: { src: '/images/mothers_day/rose.png', width: 740, height: 740 },
    right: { src: '/images/valentines_day/heart.png', width: 626, height: 626 },
  },
  dia_del_padre: {
    left: null,
    right: { src: '/images/fathers_day/father.png', width: 512, height: 512 },
  },
  colombia: {
    left: { src: '/images/colombia/flag.png', width: 662, height: 662 },
    right: null,
  },
  hot_sale: {
    left: null,
    right: { src: '/images/hot_sale/red_tag.png', width: 822, height: 414 },
  },
  black_friday: {
    left: { src: '/images/black_friday/black_tag.png', width: 740, height: 740 },
    right: null,
  },
  cyberlunes: {
    left: { src: '/images/cyber_monday/blue_tag.png', width: 640, height: 640 },
    right: null,
  },
  night_sale: {
    left: { src: '/images/night_sale/sale_tag.png', width: 512, height: 512 },
    right: null,
  },
  otro: { left: null, right: null },
}

// Colores por defecto de la barra de contador cuando la campaña no definió
// los suyos (countdown_bg_color/countdown_text_color en NULL) — mismo look
// que tenía el CampaignBanner original (fondo negro, texto blanco), para
// que campañas creadas antes de esta funcionalidad no cambien de aspecto.
export const DEFAULT_COUNTDOWN_BG_COLOR = 'Negro'
export const DEFAULT_COUNTDOWN_TEXT_COLOR = 'Blanco'
