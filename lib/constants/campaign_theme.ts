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
  // Variante para modo oscuro (ver useTheme en contexts/ThemeContext.tsx) —
  // opcional: si no se define, `src` se usa en ambos modos (comportamiento
  // por defecto, sin cambios para las campañas que no la necesitan).
  // Header.tsx decide cuál mostrar; el resto de props (width/height) se
  // comparte entre ambas variantes.
  srcDark?: string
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
  // Imagen #2 — pegada a la barra de búsqueda (~5-10px de separación, ver
  // Header.tsx). null = sin decoración derecha.
  right: CampaignDecorationImage | null
}

export const CAMPAIGN_TYPE_DECORATION: Record<CampaignType, CampaignDecoration> = {
  halloween: {
    left: { src: '/images/campaigns/halloween/bat.png', width: 662, height: 662 },
    right: { src: '/images/campaigns/halloween/pumpkin.png', width: 364, height: 364 },
  },
  // Sin imagen #1: se eliminó (ver tarea de reposicionamiento) — solo queda
  // el árbol, pegado al buscador.
  navidad: {
    left: null,
    right: { src: '/images/campaigns/christmas/christmas_tree.png', width: 740, height: 740 },
  },
  // Año Viejo y Año Nuevo: se eliminó new_year.jpg (antes imagen #2,
  // compartida entre ambas). La imagen que quedó de cada una (antes #1)
  // pasó al slot `right` porque ahora debe quedar pegada al buscador, no
  // junto al logo.
  ano_viejo: {
    left: { src: '/images/campaigns/new_year/2027.png', width: 645, height: 387 },
    right: { src: '/images/campaigns/new_years_eve/fireworks.png', width: 360, height: 360 },
  },
  ano_nuevo: {
    left: { src: '/images/campaigns/new_year/2027.png', width: 645, height: 387 },
    right: { src: '/images/campaigns/new_year/cheers_ny.png', width: 800, height: 800 },
  },
  reyes_magos: {
    left: null,
    right: { src: '/images/campaigns/three_wise_men/wise_men.png', width: 740, height: 740 },
  },
  san_valentin: {
    left: { src: '/images/campaigns/valentines_day/kiss.png', width: 360, height: 360 },
    right: { src: '/images/campaigns/valentines_day/heart_love.png', width: 626, height: 626 },
  },
  // Sin imagen #2: se eliminó (eggs.png) — la paloma se queda donde estaba.
  semana_santa: {
    left: { src: '/images/campaigns/easter_week/pigeon.png', width: 360, height: 360 },
    right: null,
  },
  dia_de_la_madre: {
    left: { src: '/images/campaigns/mothers_day/mother_rose.png', width: 740, height: 740 },
    right: { src: '/images/campaigns/valentines_day/heart_love.png', width: 626, height: 626 },
  },
  dia_del_padre: {
    left: null,
    right: {
      src: '/images/campaigns/fathers_day/father.png',
      srcDark: '/images/campaigns/fathers_day/father_night.png',
      width: 512,
      height: 512,
    },
  },
  colombia: {
    left: { src: '/images/campaigns/colombia/flag.png', width: 662, height: 662 },
    right: null,
  },
  hot_sale: {
    left: null,
    right: { src: '/images/campaigns/hot_sale/red_tag_sale.png', width: 822, height: 414 },
  },
  // Antes en `left` (junto al logo, descentrándolo al no tener contraparte
  // — ver Header.tsx). Pasa a `right` (pegada al buscador): además de
  // acercarla al buscador, el logo queda solo en el cluster centrado y por
  // lo tanto centrado de nuevo, sin necesitar ningún caso special en
  // Header.tsx (a diferencia de Colombia, que sí mantiene su decoración en
  // `left`).
  black_friday: {
    left: null,
    right: {
      src: '/images/campaigns/black_friday/b_friday.png',
      srcDark: '/images/campaigns/black_friday/b_friday_night.png',
      width: 740,
      height: 740,
    },
  },
  cyberlunes: {
    left: null,
    right: {
      src: '/images/campaigns/cyber_monday/c_monday.png',
      srcDark: '/images/campaigns/cyber_monday/c_monday_night.png',
      width: 640,
      height: 640,
    },
  },
  night_sale: {
    left: {
      src: '/images/campaigns/night_sale/sale_tag.png',
      srcDark: '/images/campaigns/night_sale/sale_tag_night.png',
      width: 512,
      height: 512,
    },
    right: null,
  },
  // Sin imagen #1: solo la playa, pegada al buscador (mismo slot que
  // navidad/hot_sale/etc.).
  summer: {
    left: null,
    right: { src: '/images/campaigns/summer/beach.png', width: 980, height: 980 },
  },
  normal: { left: null, right: null },
}

// Colores por defecto de la barra de contador cuando la campaña no definió
// los suyos (countdown_bg_color/countdown_text_color en NULL) — mismo look
// que tenía el CampaignBanner original (fondo negro, texto blanco), para
// que campañas creadas antes de esta funcionalidad no cambien de aspecto.
export const DEFAULT_COUNTDOWN_BG_COLOR = 'Negro'
export const DEFAULT_COUNTDOWN_TEXT_COLOR = 'Blanco'
