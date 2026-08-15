import { AppError } from '@/lib/errors/app_error'
import { convertToWebp } from '@/lib/storage/convert_to_webp'
import { assertValidPackedPhotoType, PACKED_PHOTO_MAX_BYTES } from './packed_photo_constraints'

// Intentos en orden decreciente de calidad/dimensión: se prueba cada uno y
// se usa el PRIMERO que entra bajo PACKED_PHOTO_MAX_BYTES — nunca se
// degrada más de lo necesario (ver requisito "mantener buena calidad
// visual"). convertToWebp ya preserva la proporción (nunca recorta ni
// deforma, ver lib/storage/convert_to_webp.ts) y nunca agranda una imagen
// más pequeña que maxDimension.
const COMPRESSION_ATTEMPTS: { maxDimension: number; quality: number }[] = [
  { maxDimension: 1280, quality: 0.82 },
  { maxDimension: 1280, quality: 0.6 },
  { maxDimension: 1000, quality: 0.55 },
  { maxDimension: 800, quality: 0.5 },
  { maxDimension: 640, quality: 0.4 },
]

// Comprime/redimensiona la foto de "pedido empacado" EN EL NAVEGADOR antes
// de que OrderStatusManager la envíe al Server Action — así el body nunca
// se acerca al límite de 1MB de Next.js, sin tocar ninguna configuración
// global. Tira AppError si el formato no es válido, o si ni el intento más
// agresivo logra bajar del presupuesto (requisito: "mostrar un error claro
// y no enviar el correo", nunca enviar una foto a medio comprimir ni
// silenciarla).
export async function compressPackedPhoto(file: File): Promise<File> {
  assertValidPackedPhotoType(file)

  let lastSize = file.size
  for (const attempt of COMPRESSION_ATTEMPTS) {
    const blob = await convertToWebp(file, attempt.maxDimension, attempt.quality)
    lastSize = blob.size
    if (blob.size <= PACKED_PHOTO_MAX_BYTES) {
      return new File([blob], 'pedido-empacado.webp', { type: 'image/webp' })
    }
  }

  throw new AppError(
    `La foto sigue pesando ${Math.ceil(lastSize / 1024)} KB después de comprimirla (máximo ${Math.round(PACKED_PHOTO_MAX_BYTES / 1024)} KB). Intenta con otra foto.`,
    'PACKED_PHOTO_TOO_LARGE'
  )
}
