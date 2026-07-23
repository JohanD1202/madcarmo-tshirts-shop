import type { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'
import {
  IMAGES_BUCKET,
  IMAGE_MAX_DIMENSION,
  IMAGE_WEBP_QUALITY,
  assertValidImageFile,
  buildTshirtImagePath,
} from './image_constraints'

type SupabaseBrowserClient = ReturnType<typeof createClient>

export type UploadedImage = { url: string; path: string }

// Reduce cualquier formato de entrada a un .webp optimizado en el navegador
// (antes lo hacía sharp en el servidor): mismo look, menos peso, y un único
// formato de salida para todo Storage.
async function convertToWebp(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AppError('No se pudo procesar la imagen', 'IMAGE_PROCESSING_FAILED')
  }

  const scale = Math.min(1, IMAGE_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new AppError('No se pudo procesar la imagen', 'IMAGE_PROCESSING_FAILED')
  }

  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', IMAGE_WEBP_QUALITY)
  )
  if (!blob) {
    throw new AppError('No se pudo procesar la imagen', 'IMAGE_PROCESSING_FAILED')
  }

  return blob
}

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

  const webp = await convertToWebp(file)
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
