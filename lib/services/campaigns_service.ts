import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { Campaign, CampaignInsert, CampaignUpdate } from '@/types/database'

// Estado derivado y texto de Home son funciones puras sin dependencia de
// Supabase — viven en lib/utils/campaign_status.ts para poder importarse
// también desde componentes cliente (ver CampaignList.tsx). Se re-exportan
// aquí para que el resto del código de servidor solo tenga que conocer un
// único módulo de "servicio de campañas".
export { getCampaignStatus, getCampaignHomeMessage, type CampaignStatus } from '@/lib/utils/campaign_status'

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
// puede matchear este rango en un instante dado; order/limit son solo un
// respaldo defensivo, no la fuente de la garantía.
export async function getActiveCampaign(): Promise<Campaign | null> {
  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .lte('starts_at', nowIso)
    .gte('ends_at', nowIso)
    .order('starts_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  handleError(error)

  return data
}

function handleCampaignError(error: PostgrestError | null): void {
  if (!error) return
  if (error.code === '23P01') {
    throw new AppError('Ya existe una campaña programada que se solapa con esas fechas', 'CAMPAIGN_DATE_OVERLAP')
  }
  if (error.code === '23514') {
    throw new AppError('La fecha de finalización debe ser posterior a la fecha de inicio', 'CAMPAIGN_INVALID_DATES')
  }
  handleError(error)
}

export async function createCampaign(input: CampaignInsert): Promise<Campaign> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .insert({
      name: input.name,
      campaign_type: input.campaign_type,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      home_message: input.home_message ?? null,
    })
    .select('*')
    .single()

  handleCampaignError(error)

  return data
}

export async function updateCampaign(id: string, updates: CampaignUpdate): Promise<Campaign> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaigns')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()

  handleCampaignError(error)

  return data
}

// Borrado físico de la campaña. promotions.campaign_id tiene ON DELETE SET
// NULL (ver 20260810000000_campaigns.sql), así que sus promociones no se
// borran ni se rompen: solo quedan sin campaña, igual que cualquier
// promoción independiente.
export async function deleteCampaign(id: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('campaigns').delete().eq('id', id)

  handleError(error)
}
