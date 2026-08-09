import type { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'
import { convertToWebp } from './convert_to_webp'
import {
  CAMPAIGN_MEDIA_BUCKET,
  HERO_IMAGE_MAX_DIMENSION,
  HERO_IMAGE_WEBP_QUALITY,
  assertValidHeroImageFile,
  assertValidHeroVideoFile,
  buildCampaignHeroMediaPath,
} from './campaign_media_constraints'

type SupabaseBrowserClient = ReturnType<typeof createClient>

export type UploadedCampaignHeroMedia = { url: string; path: string; mediaType: 'image' | 'video' }

// Mismo patrón que uploadTshirtImage (tshirt_images_client.ts): sube
// directamente al bucket desde el navegador con la sesión del admin, nunca
// dentro de una Server Action. .jpg/.png se convierten a .webp igual que
// las imágenes de camiseta (reutiliza convertToWebp).
export async function uploadCampaignHeroImage(
  supabase: SupabaseBrowserClient,
  campaignId: string,
  file: File
): Promise<UploadedCampaignHeroMedia> {
  assertValidHeroImageFile(file)

  const webp = await convertToWebp(file, HERO_IMAGE_MAX_DIMENSION, HERO_IMAGE_WEBP_QUALITY)
  const path = buildCampaignHeroMediaPath(campaignId, 'webp')

  const { error: uploadError } = await supabase.storage
    .from(CAMPAIGN_MEDIA_BUCKET)
    .upload(path, webp, { contentType: 'image/webp' })

  if (uploadError) {
    throw new AppError(uploadError.message, 'UPLOAD_FAILED')
  }

  const { data: { publicUrl } } = supabase.storage
    .from(CAMPAIGN_MEDIA_BUCKET)
    .getPublicUrl(path)

  return { url: publicUrl, path, mediaType: 'image' }
}

// Los .mp4 se suben tal cual, SIN pasar por convertToWebp — el video se
// conserva como video (requisito explícito: nunca convertir a WebP).
export async function uploadCampaignHeroVideo(
  supabase: SupabaseBrowserClient,
  campaignId: string,
  file: File
): Promise<UploadedCampaignHeroMedia> {
  assertValidHeroVideoFile(file)

  const path = buildCampaignHeroMediaPath(campaignId, 'mp4')

  const { error: uploadError } = await supabase.storage
    .from(CAMPAIGN_MEDIA_BUCKET)
    .upload(path, file, { contentType: 'video/mp4' })

  if (uploadError) {
    throw new AppError(uploadError.message, 'UPLOAD_FAILED')
  }

  const { data: { publicUrl } } = supabase.storage
    .from(CAMPAIGN_MEDIA_BUCKET)
    .getPublicUrl(path)

  return { url: publicUrl, path, mediaType: 'video' }
}

// Despacha según el tipo real del archivo — el input del admin acepta
// "image/*,video/mp4" a la vez (ver CampaignHeroMediaManager), así que cada
// archivo subido puede requerir un pipeline distinto.
export function uploadCampaignHeroMedia(
  supabase: SupabaseBrowserClient,
  campaignId: string,
  file: File
): Promise<UploadedCampaignHeroMedia> {
  if (file.type === 'video/mp4') {
    return uploadCampaignHeroVideo(supabase, campaignId, file)
  }
  return uploadCampaignHeroImage(supabase, campaignId, file)
}
