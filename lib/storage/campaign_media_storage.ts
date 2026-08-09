import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'
import { CAMPAIGN_MEDIA_BUCKET, CAMPAIGN_MEDIA_PUBLIC_PATH_MARKER } from './campaign_media_constraints'

// Mismo patrón que deleteStorageObjectByUrl (tshirt_images.ts), apuntando
// al bucket dedicado del Hero de campaña — duplicado a propósito (la
// función es trivial) para no tocar el código ya probado de tshirts.
export async function deleteCampaignMediaObjectByUrl(url: string): Promise<void> {
  const markerIndex = url.indexOf(CAMPAIGN_MEDIA_PUBLIC_PATH_MARKER)
  if (markerIndex === -1) return

  const path = url.slice(markerIndex + CAMPAIGN_MEDIA_PUBLIC_PATH_MARKER.length)
  if (!path) return

  const supabase = await createClient()
  const { error } = await supabase.storage.from(CAMPAIGN_MEDIA_BUCKET).remove([path])

  if (error) {
    throw new AppError(error.message, 'STORAGE_DELETE_FAILED', error.status)
  }
}
