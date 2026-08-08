import type { LucideIcon } from 'lucide-react'
import {
  TreePine,
  PartyPopper,
  Sparkles,
  Crown,
  Heart,
  Flower2,
  Award,
  Flag,
  Goal,
  Ghost,
  Tag,
  Zap,
  Star,
} from 'lucide-react'
import type { CampaignType } from '@/types/database'

// Configuración centralizada de "qué se ve automáticamente según el tipo de
// campaña" — la pieza que evita repetir `if campaignType === 'navidad'...`
// por todo el proyecto (ver Header.tsx, que solo hace
// CAMPAIGN_TYPE_ICON[campaign.campaign_type]). Agregar un nuevo tipo de
// campaña en el futuro solo debería tocar este archivo (más
// CAMPAIGN_TYPE_OPTIONS en campaign_types.ts).
//
// Deliberadamente NO editable desde el admin en esta etapa (ver alcance en
// AGENTS.md de la tarea): la decoración es siempre la misma para un mismo
// campaign_type.
export const CAMPAIGN_TYPE_ICON: Record<CampaignType, LucideIcon> = {
  navidad: TreePine,
  ano_nuevo: PartyPopper,
  ano_viejo: Sparkles,
  reyes_magos: Crown,
  san_valentin: Heart,
  dia_de_la_madre: Flower2,
  dia_del_padre: Award,
  dia_de_la_independencia: Flag,
  partido_de_colombia: Goal,
  halloween: Ghost,
  black_friday: Tag,
  cyberlunes: Zap,
  otro: Star,
}

// Colores por defecto de la barra de contador cuando la campaña no definió
// los suyos (countdown_bg_color/countdown_text_color en NULL) — mismo look
// que tenía el CampaignBanner original (fondo negro, texto blanco), para
// que campañas creadas antes de esta funcionalidad no cambien de aspecto.
export const DEFAULT_COUNTDOWN_BG_COLOR = 'Negro'
export const DEFAULT_COUNTDOWN_TEXT_COLOR = 'Blanco'
