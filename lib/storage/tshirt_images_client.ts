import type { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'
import { convertToWebp } from './convert_to_webp'
import {
  IMAGES_BUCKET,
  IMAGE_MAX_DIMENSION,
  IMAGE_WEBP_QUALITY,
  assertValidImageFile,
  buildTshirtImagePath,
} from './image_constraints'

type SupabaseBrowserClient = ReturnType<typeof createClient>

export type UploadedImage = { url: string; path: string }

// Sube directamente al bucket de Supabase Storage desde el navegador, con la
// sesión del usuario autenticado (misma cookie de sesión que usa el server
// client, por lo que las policies RLS aplican igual). El archivo nunca viaja
// dentro de una Server Action.
export async function uploadTshirtImage(
  supabase: SupabaseBrowserClient,
  tshirtId: string,
  file: File
): Promise<UploadedImage> {
  assertValidImageFile(file)

  const webp = await convertToWebp(file, IMAGE_MAX_DIMENSION, IMAGE_WEBP_QUALITY)
  const path = buildTshirtImagePath(tshirtId)

  const { error: uploadError } = await supabase.storage
    .from(IMAGES_BUCKET)
    .upload(path, webp, { contentType: 'image/webp' })

  if (uploadError) {
    throw new AppError(uploadError.message, 'UPLOAD_FAILED')
  }

  const { data: { publicUrl } } = supabase.storage
    .from(IMAGES_BUCKET)
    .getPublicUrl(path)

  return { url: publicUrl, path }
}
