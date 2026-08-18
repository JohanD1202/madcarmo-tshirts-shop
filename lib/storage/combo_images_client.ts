import type { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'
import { convertToWebp } from './convert_to_webp'
import {
  IMAGES_BUCKET,
  IMAGE_MAX_DIMENSION,
  IMAGE_WEBP_QUALITY,
  assertValidImageFile,
  buildComboImagePath,
} from './image_constraints'

type SupabaseBrowserClient = ReturnType<typeof createClient>

export type UploadedImage = { url: string; path: string }

// Mismo bucket, conversión a webp y límites que uploadTshirtImage/
// uploadCapImage — solo cambia el prefijo de ruta (buildComboImagePath).
// deleteStorageObjectByUrl (tshirt_images.ts) ya es genérico por bucket/
// marker y se reutiliza tal cual para borrar imágenes de Combos.
export async function uploadComboImage(
  supabase: SupabaseBrowserClient,
  comboId: string,
  file: File
): Promise<UploadedImage> {
  assertValidImageFile(file)

  const webp = await convertToWebp(file, IMAGE_MAX_DIMENSION, IMAGE_WEBP_QUALITY)
  const path = buildComboImagePath(comboId)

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
