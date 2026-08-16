import type { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'
import { convertToWebp } from './convert_to_webp'
import {
  IMAGES_BUCKET,
  IMAGE_MAX_DIMENSION,
  IMAGE_WEBP_QUALITY,
  assertValidImageFile,
  buildCapImagePath,
} from './image_constraints'

type SupabaseBrowserClient = ReturnType<typeof createClient>

export type UploadedImage = { url: string; path: string }

// Mismo bucket, conversión a webp y límites que uploadTshirtImage (ver
// tshirt_images_client.ts) — solo cambia el prefijo de ruta (buildCapImagePath).
// deleteStorageObjectByUrl (tshirt_images.ts) ya es genérico por bucket/marker
// y se reutiliza tal cual para borrar imágenes de gorras, sin necesitar una
// función hermana acá.
export async function uploadCapImage(
  supabase: SupabaseBrowserClient,
  capId: string,
  file: File
): Promise<UploadedImage> {
  assertValidImageFile(file)

  const webp = await convertToWebp(file, IMAGE_MAX_DIMENSION, IMAGE_WEBP_QUALITY)
  const path = buildCapImagePath(capId)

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
