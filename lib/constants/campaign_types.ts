import type { CampaignType } from '@/types/database'

// Catálogo fijo de tipos de campaña (mismo orden que el CHECK de
// supabase/migrations/20260810000000_campaigns.sql, actualizado por
// 20260814000000_campaign_types_schedule_update.sql). Compartido entre el
// formulario de admin (select) y CAMPAIGN_TYPE_LABELS (etiquetas mostradas
// en el panel).
export const CAMPAIGN_TYPE_OPTIONS: { value: CampaignType; label: string }[] = [
  { value: 'navidad', label: 'Navidad' },
  { value: 'ano_nuevo', label: 'Año Nuevo' },
  { value: 'ano_viejo', label: 'Año Viejo' },
  { value: 'reyes_magos', label: 'Reyes Magos' },
  { value: 'san_valentin', label: 'San Valentín' },
  { value: 'semana_santa', label: 'Semana Santa' },
  { value: 'dia_de_la_madre', label: 'Día de la Madre' },
  { value: 'dia_del_padre', label: 'Día del Padre' },
  { value: 'colombia', label: 'Colombia' },
  { value: 'halloween', label: 'Halloween' },
  { value: 'hot_sale', label: 'Hot Sale' },
  { value: 'black_friday', label: 'Black Friday' },
  { value: 'cyberlunes', label: 'Cyber Monday' },
  { value: 'night_sale', label: 'Night Sale' },
  { value: 'summer', label: 'Summer' },
  { value: 'normal', label: 'Normal' },
]

export const CAMPAIGN_TYPE_LABELS: Record<CampaignType, string> = Object.fromEntries(
  CAMPAIGN_TYPE_OPTIONS.map((option) => [option.value, option.label])
) as Record<CampaignType, string>

export function isCampaignType(value: string): value is CampaignType {
  return CAMPAIGN_TYPE_OPTIONS.some((option) => option.value === value)
}
