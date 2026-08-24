import { cache } from 'react'
import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { Campaign, CampaignInsert, CampaignUpdate } from '@/types/database'
import { syncPromotionsToCampaignSchedule, clearCampaignScheduleForCampaign } from '@/lib/services/promotions_service'
import { isWithinNightSaleWindow } from '@/lib/utils/night_sale'

// Estado derivado y texto de Home son funciones puras sin dependencia de
// Supabase — viven en lib/utils/campaign_status.ts para poder importarse
// también desde componentes cliente (ver CampaignList.tsx). Se re-exportan
// aquí para que el resto del código de servidor solo tenga que conocer un
// único módulo de "servicio de campañas".
export { getCampaignStatus, getCampaignCountdownText, type CampaignStatus } from '@/lib/utils/campaign_status'

export async function getCampaigns(): Promise<Campaign[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .order('starts_at', { ascending: false })

  handleError(error)

  return data ?? []
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  handleError(error)

  return data
}

// La campaña vigente ahora mismo, si existe (ver Home). El constraint
// campaigns_no_overlap en base de datos garantiza que como mucho una fila
// CON fechas (campaign_type <> 'normal') puede matchear este rango en un
// instante dado; order/limit son solo un respaldo defensivo, no la fuente
// de la garantía. is_active es un interruptor manual adicional (ver
// 20260811010000_campaigns_manual_active.sql): una campaña dentro de su
// rango de fechas pero apagada a mano no cuenta como vigente para el Home,
// aunque sigue impidiendo (por sus fechas) que se cree otra campaña que se
// solape con ella.
//
// starts_at <= now <= ends_at NO es suficiente para "night_sale": esa fila
// guarda el rango EXTERIOR completo (ver buildNightSaleSchedule en
// lib/utils/night_sale.ts), que incluye también las tardes intermedias en
// las que la campaña no debe mostrarse. Por eso, si la fila que matchea el
// rango es night_sale, se exige además estar dentro de la ventana nocturna
// actual (18:00-06:00 Bogotá) — fuera de ella, se cae al fallback "normal"
// de abajo exactamente igual que si no hubiera ninguna fila con fechas.
//
// "normal" (ver 20260905000000_campaign_normal_permanent.sql) es la base
// permanente de la tienda: nunca tiene starts_at/ends_at, así que no puede
// competir con el query de arriba. Se resuelve como fallback SOLO cuando
// ninguna campaña con fechas está vigente ahora mismo — una campaña
// temática vigente siempre tiene prioridad sobre "normal". El índice único
// parcial campaigns_normal_single_active garantiza como mucho una fila
// "normal" con is_active = TRUE; limit(1) es un respaldo defensivo
// adicional, mismo patrón que el query de arriba.
// Envuelta en React cache(): el layout raíz (header/countdown bar) y Home
// (hero de campaña) la llaman por separado dentro del mismo request — con
// cache() se resuelve con una sola consulta en vez de repetirla, mismo
// patrón que ya usa tshirts_service.getTshirtBySlug. Deduplicación dentro
// de UN request, nunca entre requests/usuarios (sin TTL, sin revalidate).
export const getActiveCampaign = cache(async (): Promise<Campaign | null> => {
  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .neq('campaign_type', 'normal')
    .lte('starts_at', nowIso)
    .gte('ends_at', nowIso)
    .eq('is_active', true)
    .order('starts_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  handleError(error)

  if (data && (data.campaign_type !== 'night_sale' || isWithinNightSaleWindow(nowIso))) {
    return data
  }

  const { data: normalCampaign, error: normalError } = await supabase
    .from('campaigns')
    .select('*')
    .eq('campaign_type', 'normal')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  handleError(normalError)

  return normalCampaign
})

function handleCampaignError(error: PostgrestError | null): void {
  if (!error) return
  if (error.code === '23P01') {
    throw new AppError('Ya existe una campaña programada que se solapa con esas fechas', 'CAMPAIGN_DATE_OVERLAP')
  }
  if (error.code === '23514') {
    // Distingue entre los CHECK de campaigns por nombre de constraint
    // (todos son 23514) — createCampaignAction/updateCampaignAction ya
    // validan esto antes de llamar al servicio, así que este catch es solo
    // respaldo defensivo, igual filosofía que el trigger de campaign_hero_media.
    if (error.message.includes('campaigns_countdown_colors_distinct')) {
      throw new AppError('El color de fondo y el color de letras deben ser diferentes', 'CAMPAIGN_COUNTDOWN_COLORS_EQUAL')
    }
    if (error.message.includes('campaigns_normal_dates_null')) {
      throw new AppError('La campaña Normal no admite fecha de inicio ni de finalización', 'CAMPAIGN_NORMAL_DATES_NOT_ALLOWED')
    }
    throw new AppError('La fecha de finalización debe ser posterior a la fecha de inicio', 'CAMPAIGN_INVALID_DATES')
  }
  handleError(error)
}

export async function createCampaign(input: CampaignInsert): Promise<Campaign> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .insert({
      // input.id: generado en el cliente para poder subir los Heroes a
      // Storage antes de que la fila exista (ver CampaignInsert.id y
      // createCampaignAction) — si no se provee, la columna usa su default
      // (uuid_generate_v4()), igual que antes.
      id: input.id,
      name: input.name,
      campaign_type: input.campaign_type,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      countdown_text: input.countdown_text ?? null,
      countdown_bg_color: input.countdown_bg_color ?? null,
      countdown_text_color: input.countdown_text_color ?? null,
      hero_title: input.hero_title ?? null,
      hero_subtitle: input.hero_subtitle ?? null,
    })
    .select('*')
    .single()

  handleCampaignError(error)

  return data
}

// Si starts_at y/o ends_at cambian, re-sincroniza las promociones asociadas
// que tengan "usar el horario de la campaña" activado (ver
// syncPromotionsToCampaignSchedule en promotions_service.ts). Se usan las
// fechas ya devueltas por el UPDATE (`data`), nunca las de `updates`, para
// que la sincronización siempre parta de lo que quedó realmente guardado en
// la campaña — `data` siempre trae ambas, aunque solo una de las dos haya
// cambiado (NULL para campañas "normal", ver campaigns_normal_dates_null).
export async function updateCampaign(id: string, updates: CampaignUpdate): Promise<Campaign> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()

  handleCampaignError(error)

  if (updates.starts_at !== undefined || updates.ends_at !== undefined) {
    await syncPromotionsToCampaignSchedule(id, data.starts_at, data.ends_at)
  }

  return data
}

// Interruptor manual Activa/Inactiva, mismo patrón que setPromotionActive()
// en promotions_service.ts. No toca starts_at/ends_at.
export async function setCampaignActive(id: string, active: boolean): Promise<Campaign> {
  return updateCampaign(id, { is_active: active })
}

// Borrado físico de la campaña. promotions.campaign_id tiene ON DELETE SET
// NULL (ver 20260810000000_campaigns.sql), así que sus promociones no se
// borran ni se rompen: solo quedan sin campaña, igual que cualquier
// promoción independiente. Antes de borrar, se apaga use_campaign_schedule
// en sus promociones (ver clearCampaignScheduleForCampaign) para que
// ninguna quede marcada como "sincronizada" con una campaña que ya no
// existe.
export async function deleteCampaign(id: string): Promise<void> {
  await clearCampaignScheduleForCampaign(id)

  const supabase = await createClient()
  const { error } = await supabase.from('campaigns').delete().eq('id', id)

  handleError(error)
}
