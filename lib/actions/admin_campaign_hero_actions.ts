'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import {
  addCampaignHeroMedia,
  deleteCampaignHeroMedia,
  setPrimaryCampaignHeroMedia,
} from '@/lib/services/campaign_hero_media_service'
import { deleteCampaignMediaObjectByUrl } from '@/lib/storage/campaign_media_storage'
import { errorMessage } from './action_state'

// Mismo esqueleto que addTshirtImageAction/deleteTshirtImageAction/
// setMainImageAction en admin_tshirts_actions.ts.

export async function addCampaignHeroMediaAction(
  campaignId: string,
  mediaType: 'image' | 'video',
  url: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!url) return { error: 'Falta el archivo a agregar' }

    await addCampaignHeroMedia(campaignId, mediaType, url)

    revalidatePath('/admin/campanas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al subir el Hero') }
  }
}

export async function deleteCampaignHeroMediaAction(
  mediaId: string,
  mediaUrl: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteCampaignHeroMedia(mediaId)
    await deleteCampaignMediaObjectByUrl(mediaUrl)

    revalidatePath('/admin/campanas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar el Hero') }
  }
}

export async function setCampaignHeroPrimaryAction(
  campaignId: string,
  mediaId: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setPrimaryCampaignHeroMedia(campaignId, mediaId)

    revalidatePath('/admin/campanas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el Hero principal') }
  }
}
