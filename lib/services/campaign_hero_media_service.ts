import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { CampaignHeroMedia } from '@/types/database'

const MAX_HERO_MEDIA_PER_CAMPAIGN = 5

// Servicio dedicado (no repository/datasource como tshirts_service.ts) —
// campañas usa un patrón simple de acceso directo a Supabase, ver
// campaigns_service.ts; el Hero de campaña sigue el mismo patrón.

export async function getCampaignHeroMedia(campaignId: string): Promise<CampaignHeroMedia[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaign_hero_media')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('sequence', { ascending: true })

  handleError(error)

  return data ?? []
}

// Conteo sin traer las filas — usado por updateCampaignAction para validar
// "al menos 1 Hero" sin pedir la tabla completa (ver admin_campaigns_actions.ts).
export async function getCampaignHeroMediaCount(campaignId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('campaign_hero_media')
    .select('*', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)

  handleError(error)

  return count ?? 0
}

// Todas las filas de todas las campañas de una vez, para /admin/campanas
// (que lista todas las campañas y necesita el Hero de cada una) — mismo
// motivo que promotionCountByCampaign en app/admin/campanas/page.tsx: una
// sola consulta en vez de N round-trips, uno por campaña.
export async function getAllCampaignHeroMedia(): Promise<CampaignHeroMedia[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('campaign_hero_media')
    .select('*')
    .order('sequence', { ascending: true })

  handleError(error)

  return data ?? []
}

// El primero subido queda automáticamente como Hero principal (is_primary),
// de forma determinista (nunca aleatoria): el conteo es 0 solo para la
// primera fila que se inserta de esa campaña. Subidas múltiples se insertan
// secuencialmente desde el cliente (ver CampaignHeroMediaManager), así que
// `sequence` siempre refleja el orden real de subida.
export async function addCampaignHeroMedia(
  campaignId: string,
  mediaType: 'image' | 'video',
  url: string
): Promise<CampaignHeroMedia> {
  const supabase = await createClient()

  const { count, error: countError } = await supabase
    .from('campaign_hero_media')
    .select('*', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)

  handleError(countError)

  if ((count ?? 0) >= MAX_HERO_MEDIA_PER_CAMPAIGN) {
    throw new AppError('Una campaña no puede tener más de 5 Heroes', 'HERO_MEDIA_LIMIT')
  }

  const { data, error } = await supabase
    .from('campaign_hero_media')
    .insert({
      campaign_id: campaignId,
      media_type: mediaType,
      url,
      sequence: count ?? 0,
      is_primary: (count ?? 0) === 0,
    })
    .select('*')
    .single()

  handleError(error)

  return data
}

// Si la fila borrada era el Hero principal y quedan otras, promueve la de
// menor `sequence` — una campaña con Heroes nunca debe quedar sin uno
// principal (evita que el carrusel pierda su índice inicial de referencia).
export async function deleteCampaignHeroMedia(id: string): Promise<void> {
  const supabase = await createClient()

  const { data: deleted, error: fetchError } = await supabase
    .from('campaign_hero_media')
    .select('campaign_id, is_primary')
    .eq('id', id)
    .maybeSingle()

  handleError(fetchError)

  const { error: deleteError } = await supabase.from('campaign_hero_media').delete().eq('id', id)

  handleError(deleteError)

  if (!deleted?.is_primary) return

  const { data: remaining, error: remainingError } = await supabase
    .from('campaign_hero_media')
    .select('id')
    .eq('campaign_id', deleted.campaign_id)
    .order('sequence', { ascending: true })
    .limit(1)
    .maybeSingle()

  handleError(remainingError)

  if (remaining) {
    const { error: promoteError } = await supabase
      .from('campaign_hero_media')
      .update({ is_primary: true })
      .eq('id', remaining.id)

    handleError(promoteError)
  }
}

// Dos updates secuenciales (nunca Promise.all): primero apaga el principal
// viejo, después enciende el nuevo — el índice único parcial
// campaign_hero_media_one_primary_per_campaign exige que nunca haya dos
// filas con is_primary = true a la vez para la misma campaña.
export async function setPrimaryCampaignHeroMedia(campaignId: string, mediaId: string): Promise<void> {
  const supabase = await createClient()

  const { error: unsetError } = await supabase
    .from('campaign_hero_media')
    .update({ is_primary: false })
    .eq('campaign_id', campaignId)
    .neq('id', mediaId)
    .eq('is_primary', true)

  handleError(unsetError)

  const { error: setError } = await supabase
    .from('campaign_hero_media')
    .update({ is_primary: true })
    .eq('id', mediaId)

  handleError(setError)
}
