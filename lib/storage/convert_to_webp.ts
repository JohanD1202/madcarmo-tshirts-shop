import { AppError } from '@/lib/errors/app_error'

// Reduce cualquier formato de imagen de entrada a un .webp optimizado en el
// navegador (antes lo hacía sharp en el servidor). Extraído de
// tshirt_images_client.ts para que el pipeline de subida de imágenes
// (redimensionar + convertir a webp) tenga una única fuente compartida
// entre camisetas y Hero de campaña, en vez de dos implementaciones que
// puedan divergir — mismo comportamiento, solo parametrizado por
// maxDimension/quality para que cada llamador use sus propias constantes
// (ver IMAGE_MAX_DIMENSION/IMAGE_WEBP_QUALITY en image_constraints.ts y
// HERO_IMAGE_MAX_DIMENSION/HERO_IMAGE_WEBP_QUALITY en
// campaign_media_constraints.ts).
export async function convertToWebp(file: File, maxDimension: number, quality: number): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AppError('No se pudo procesar la imagen', 'IMAGE_PROCESSING_FAILED')
  }

  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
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
    canvas.toBlob(resolve, 'image/webp', quality)
  )
  if (!blob) {
    throw new AppError('No se pudo procesar la imagen', 'IMAGE_PROCESSING_FAILED')
  }

  return blob
}
