'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { isCampaignType } from '@/lib/constants/campaign_types'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { createCampaign, updateCampaign, deleteCampaign, setCampaignActive, getCampaign } from '@/lib/services/campaigns_service'
import { addCampaignHeroMedia, getCampaignHeroMediaCount } from '@/lib/services/campaign_hero_media_service'
import { MAX_CAMPAIGN_HERO_MEDIA } from '@/lib/storage/campaign_media_constraints'
import { bogotaDatetimeLocalToISOString } from '@/lib/utils/bogota_time'
import { buildNightSaleSchedule } from '@/lib/utils/night_sale'
import type { CampaignType } from '@/types/database'

// Validación de "fondo ≠ letras" server-side — no confiar únicamente en el
// formulario (ver también el CHECK campaigns_countdown_colors_distinct en
// BD, que es el último respaldo si esto se saltara de alguna forma).
function validateCountdownColors(bgColor: string, textColor: string): string | null {
  if (bgColor && textColor && bgColor === textColor) {
    return 'El color de fondo y el color de letras deben ser diferentes'
  }
  return null
}

type ParsedHeroMedia = { media_type: 'image' | 'video'; url: string }

// El Hero ya está subido a Storage cuando se llega acá (ver
// CampaignHeroDraftManager en el formulario) — este JSON solo trae las
// referencias (tipo + url) en el orden en que deben insertarse. No confiar
// ciegamente en su forma: viene de un FormData.
function parseHeroMediaInput(raw: string | null): ParsedHeroMedia[] | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!Array.isArray(parsed)) return null

  const valid: ParsedHeroMedia[] = []
  for (const item of parsed as unknown[]) {
    const candidate = item as { media_type?: unknown; url?: unknown } | null
    if (
      candidate &&
      typeof candidate === 'object' &&
      (candidate.media_type === 'image' || candidate.media_type === 'video') &&
      typeof candidate.url === 'string' &&
      candidate.url.length > 0
    ) {
      valid.push({ media_type: candidate.media_type, url: candidate.url })
    }
  }
  return valid.length === parsed.length ? valid : null
}

export async function createCampaignAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const campaignId = (formData.get('campaign_id') as string | null) || ''
    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const campaignType = (formData.get('campaign_type') as string | null) ?? ''
    const startsAtRaw = formData.get('starts_at') as string | null
    const endsAtRaw = formData.get('ends_at') as string | null
    const countdownText = (formData.get('countdown_text') as string | null)?.trim() ?? ''
    const countdownBgColor = (formData.get('countdown_bg_color') as string | null)?.trim() ?? ''
    const countdownTextColor = (formData.get('countdown_text_color') as string | null)?.trim() ?? ''
    const heroTitle = (formData.get('hero_title') as string | null)?.trim() ?? ''
    const heroSubtitle = (formData.get('hero_subtitle') as string | null)?.trim() ?? ''

    if (!campaignId) return { error: 'Falta el identificador de la campaña' }
    if (!name) return { error: 'El nombre es requerido' }
    if (!isCampaignType(campaignType)) return { error: 'Selecciona un tipo de campaña válido' }

    // Título, subtítulo y Hero son obligatorios para toda campaña nueva
    // (nunca para las ya existentes, ver updateCampaignAction) — no confiar
    // solo en el `required` del formulario.
    if (!heroTitle) return { error: 'El título es obligatorio' }
    if (!heroSubtitle) return { error: 'El subtítulo es obligatorio' }

    const heroMedia = parseHeroMediaInput(formData.get('hero_media') as string | null)
    if (!heroMedia || heroMedia.length === 0) return { error: 'Debes añadir al menos un Hero' }
    if (heroMedia.length > MAX_CAMPAIGN_HERO_MEDIA) {
      return { error: `Una campaña no puede tener más de ${MAX_CAMPAIGN_HERO_MEDIA} Heroes` }
    }

    // "normal" (base permanente de la tienda, ver campaigns_normal_dates_null
    // en BD): nunca tiene fechas ni contador, sin importar lo que
    // CampaignForm haya enviado — ver mismo criterio en updateCampaignAction.
    const isNormal = campaignType === 'normal'

    // Night Sale: el admin solo elige días (night_start_date/night_end_date,
    // <input type="date">), nunca horas — las horas 6PM-6AM se resuelven acá
    // en el servidor (buildNightSaleSchedule), nunca a partir de starts_at/
    // ends_at que pudiera llegar del formulario. Así ni siquiera una request
    // manipulada puede meterle una hora arbitraria a una campaña Night Sale.
    let startsAt: string | null
    let endsAt: string | null

    if (isNormal) {
      startsAt = null
      endsAt = null
    } else if (campaignType === 'night_sale') {
      const nightStartDate = (formData.get('night_start_date') as string | null) ?? ''
      const nightEndDate = (formData.get('night_end_date') as string | null) ?? ''
      const schedule = buildNightSaleSchedule(nightStartDate, nightEndDate)
      if (!schedule) return { error: 'Selecciona la fecha inicial y final de Night Sale' }
      startsAt = schedule.startsAt
      endsAt = schedule.endsAt
    } else {
      startsAt = bogotaDatetimeLocalToISOString(startsAtRaw)
      endsAt = bogotaDatetimeLocalToISOString(endsAtRaw)
    }

    if (!isNormal) {
      if (!startsAt || !endsAt) return { error: 'La fecha de inicio y finalización son requeridas' }
      if (new Date(endsAt) <= new Date(startsAt)) {
        return {
          error:
            campaignType === 'night_sale'
              ? 'La fecha final de Night Sale debe ser posterior a la inicial'
              : 'La fecha de finalización debe ser posterior a la fecha de inicio',
        }
      }

      const colorsError = validateCountdownColors(countdownBgColor, countdownTextColor)
      if (colorsError) return { error: colorsError }
    }

    const campaign = await createCampaign({
      id: campaignId,
      name,
      campaign_type: campaignType as CampaignType,
      starts_at: startsAt,
      ends_at: endsAt,
      countdown_text: isNormal ? null : (countdownText || null),
      countdown_bg_color: isNormal ? null : (countdownBgColor || null),
      countdown_text_color: isNormal ? null : (countdownTextColor || null),
      hero_title: heroTitle,
      hero_subtitle: heroSubtitle,
    })

    try {
      // El primero insertado queda Hero principal automáticamente (ver
      // addCampaignHeroMedia) — CampaignForm ya reordenó heroMedia para que
      // el elegido como principal por el admin sea el primero de la lista.
      for (const media of heroMedia) {
        await addCampaignHeroMedia(campaign.id, media.media_type, media.url)
      }
    } catch (heroErr) {
      // Evita dejar una campaña sin Hero (inválida según las reglas nuevas)
      // dando vueltas en el panel: si falla la asociación, se borra la
      // campaña recién creada (cascada se lleva los Hero ya insertados) y
      // se le pide al admin reintentar. Los archivos ya subidos a Storage
      // no se limpian acá — mismo nivel de tolerancia que ya existe hoy si
      // se abandona TshirtForm a mitad de creación.
      await deleteCampaign(campaign.id).catch(() => {})
      throw heroErr
    }

    revalidatePath('/admin/campanas')
    revalidatePath('/admin')
    revalidateStorefront()

    return { success: 'Campaña creada' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la campaña') }
  }
}

export async function updateCampaignAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la campaña' }

    const updates: {
      name?: string
      campaign_type?: CampaignType
      starts_at?: string | null
      ends_at?: string | null
      countdown_text?: string | null
      countdown_bg_color?: string | null
      countdown_text_color?: string | null
      hero_title?: string | null
      hero_subtitle?: string | null
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    if (formData.has('campaign_type')) {
      const campaignType = formData.get('campaign_type') as string
      if (!isCampaignType(campaignType)) return { error: 'Selecciona un tipo de campaña válido' }
      updates.campaign_type = campaignType
    }

    // CampaignForm siempre envía campaign_type en cada submit (igual que
    // name/starts_at/etc.), así que esto refleja el tipo efectivo de la
    // campaña para esta actualización. Mismo motivo que en
    // createCampaignAction: Night Sale resuelve sus horas 6PM-6AM en el
    // servidor a partir de night_start_date/night_end_date, nunca confía en
    // un starts_at/ends_at libre que pudiera llegar del formulario.
    const effectiveCampaignType = formData.get('campaign_type') as CampaignType | null
    const isNormal = effectiveCampaignType === 'normal'

    if (isNormal) {
      // "normal" (base permanente de la tienda, ver
      // campaigns_normal_dates_null en BD): nunca tiene fechas ni contador.
      // Se fuerza a NULL sin importar lo que haya llegado en el FormData
      // (CampaignForm.tsx ya no envía estos campos para este tipo, pero no
      // hay que confiar en eso) — así una campaña que pasa de un tipo con
      // fechas a "normal" también limpia cualquier valor viejo.
      updates.starts_at = null
      updates.ends_at = null
      updates.countdown_text = null
      updates.countdown_bg_color = null
      updates.countdown_text_color = null
    } else if (effectiveCampaignType === 'night_sale') {
      const nightStartDate = (formData.get('night_start_date') as string | null) ?? ''
      const nightEndDate = (formData.get('night_end_date') as string | null) ?? ''
      const schedule = buildNightSaleSchedule(nightStartDate, nightEndDate)
      if (!schedule) return { error: 'Selecciona la fecha inicial y final de Night Sale' }
      if (new Date(schedule.endsAt) <= new Date(schedule.startsAt)) {
        return { error: 'La fecha final de Night Sale debe ser posterior a la inicial' }
      }
      updates.starts_at = schedule.startsAt
      updates.ends_at = schedule.endsAt
    } else {
      if (formData.has('starts_at')) {
        const startsAt = bogotaDatetimeLocalToISOString(formData.get('starts_at') as string)
        if (!startsAt) return { error: 'La fecha de inicio es requerida' }
        updates.starts_at = startsAt
      }

      if (formData.has('ends_at')) {
        const endsAt = bogotaDatetimeLocalToISOString(formData.get('ends_at') as string)
        if (!endsAt) return { error: 'La fecha de finalización es requerida' }
        updates.ends_at = endsAt
      }

      if (updates.starts_at && updates.ends_at && new Date(updates.ends_at) <= new Date(updates.starts_at)) {
        return { error: 'La fecha de finalización debe ser posterior a la fecha de inicio' }
      }
    }

    if (!isNormal) {
      if (formData.has('countdown_text')) {
        updates.countdown_text = (formData.get('countdown_text') as string).trim() || null
      }

      if (formData.has('countdown_bg_color')) {
        updates.countdown_bg_color = (formData.get('countdown_bg_color') as string).trim() || null
      }

      if (formData.has('countdown_text_color')) {
        updates.countdown_text_color = (formData.get('countdown_text_color') as string).trim() || null
      }

      if (updates.countdown_bg_color !== undefined && updates.countdown_text_color !== undefined) {
        const colorsError = validateCountdownColors(updates.countdown_bg_color ?? '', updates.countdown_text_color ?? '')
        if (colorsError) return { error: colorsError }
      }
    }

    if (formData.has('hero_title')) {
      updates.hero_title = (formData.get('hero_title') as string).trim() || null
    }

    if (formData.has('hero_subtitle')) {
      updates.hero_subtitle = (formData.get('hero_subtitle') as string).trim() || null
    }

    // Campañas viejas pueden tener título/subtítulo/Hero vacíos — nunca se
    // les exige nada mientras sigan igual de vacías (no romper campañas
    // existentes). Pero en cuanto CUALQUIERA de los tres deja de estar
    // vacío (el admin está configurando el Hero), se exige que los tres lo
    // estén — regla "todo o nada", evita dejarla a medias.
    if (updates.hero_title !== undefined || updates.hero_subtitle !== undefined) {
      const existing = await getCampaign(id)
      if (!existing) return { error: 'La campaña ya no existe' }

      const finalTitle = (updates.hero_title !== undefined ? updates.hero_title : existing.hero_title)?.trim() ?? ''
      const finalSubtitle = (updates.hero_subtitle !== undefined ? updates.hero_subtitle : existing.hero_subtitle)?.trim() ?? ''
      const heroCount = await getCampaignHeroMediaCount(id)

      const hasAny = Boolean(finalTitle) || Boolean(finalSubtitle) || heroCount > 0
      if (hasAny) {
        if (!finalTitle) return { error: 'El título es obligatorio' }
        if (!finalSubtitle) return { error: 'El subtítulo es obligatorio' }
        if (heroCount === 0) return { error: 'Debes añadir al menos un Hero' }
      }
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateCampaign(id, updates)

    revalidatePath('/admin/campanas')
    revalidatePath('/admin')
    revalidateStorefront()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

export async function toggleCampaignActiveAction(id: string, active: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setCampaignActive(id, active)

    revalidatePath('/admin/campanas')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la campaña') }
  }
}

export async function deleteCampaignAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteCampaign(id)

    revalidatePath('/admin/campanas')
    revalidatePath('/admin/promociones')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la campaña') }
  }
}
