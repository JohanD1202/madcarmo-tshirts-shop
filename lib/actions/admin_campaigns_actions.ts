'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { isCampaignType } from '@/lib/constants/campaign_types'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { createCampaign, updateCampaign, deleteCampaign, setCampaignActive } from '@/lib/services/campaigns_service'
import { bogotaDatetimeLocalToISOString } from '@/lib/utils/bogota_time'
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

export async function createCampaignAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const campaignType = (formData.get('campaign_type') as string | null) ?? ''
    const startsAtRaw = formData.get('starts_at') as string | null
    const endsAtRaw = formData.get('ends_at') as string | null
    const homeMessage = (formData.get('home_message') as string | null)?.trim() ?? ''
    const countdownBgColor = (formData.get('countdown_bg_color') as string | null)?.trim() ?? ''
    const countdownTextColor = (formData.get('countdown_text_color') as string | null)?.trim() ?? ''
    const heroTitle = (formData.get('hero_title') as string | null)?.trim() ?? ''
    const heroSubtitle = (formData.get('hero_subtitle') as string | null)?.trim() ?? ''

    if (!name) return { error: 'El nombre es requerido' }
    if (!isCampaignType(campaignType)) return { error: 'Selecciona un tipo de campaña válido' }

    const startsAt = bogotaDatetimeLocalToISOString(startsAtRaw)
    const endsAt = bogotaDatetimeLocalToISOString(endsAtRaw)
    if (!startsAt || !endsAt) return { error: 'La fecha de inicio y finalización son requeridas' }
    if (new Date(endsAt) <= new Date(startsAt)) {
      return { error: 'La fecha de finalización debe ser posterior a la fecha de inicio' }
    }

    const colorsError = validateCountdownColors(countdownBgColor, countdownTextColor)
    if (colorsError) return { error: colorsError }

    await createCampaign({
      name,
      campaign_type: campaignType as CampaignType,
      starts_at: startsAt,
      ends_at: endsAt,
      home_message: homeMessage || null,
      countdown_bg_color: countdownBgColor || null,
      countdown_text_color: countdownTextColor || null,
      hero_title: heroTitle || null,
      hero_subtitle: heroSubtitle || null,
    })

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
      starts_at?: string
      ends_at?: string
      home_message?: string | null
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

    if (formData.has('home_message')) {
      updates.home_message = (formData.get('home_message') as string).trim() || null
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

    if (formData.has('hero_title')) {
      updates.hero_title = (formData.get('hero_title') as string).trim() || null
    }

    if (formData.has('hero_subtitle')) {
      updates.hero_subtitle = (formData.get('hero_subtitle') as string).trim() || null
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
