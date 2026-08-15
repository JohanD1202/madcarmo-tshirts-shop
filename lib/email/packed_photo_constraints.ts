import { AppError } from '@/lib/errors/app_error'

// Constraints de la foto opcional de "pedido empacado" (ver
// OrderStatusManager.tsx / admin_orders_actions.ts) — deliberadamente
// separadas de lib/storage/image_constraints.ts: esas rigen el pipeline de
// SUBIDA A STORAGE de imágenes de producto (tope 5MB, cualquier image/*).
// Esta foto nunca toca Storage ni la base de datos — solo viaja al Server
// Action para adjuntarse al correo, así que su tope real es el límite de
// 1MB del body completo de un Server Action de Next.js (ver
// https://nextjs.org/docs/app/api-reference/functions/server-actions#size-limitation),
// no aumentado globalmente a propósito (ver requisito "NO aumentar
// globalmente el límite de Server Actions"). Por eso el archivo se
// comprime en el navegador ANTES de enviarse (ver compress_packed_photo.ts)
// hasta caer bajo PACKED_PHOTO_MAX_BYTES, con margen de sobra bajo 1MB.
export const PACKED_PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const PACKED_PHOTO_ACCEPT_ATTR = PACKED_PHOTO_ACCEPTED_TYPES.join(',')

export const PACKED_PHOTO_MAX_BYTES = 800 * 1024

export function assertValidPackedPhotoType(file: File): void {
  if (!PACKED_PHOTO_ACCEPTED_TYPES.includes(file.type as (typeof PACKED_PHOTO_ACCEPTED_TYPES)[number])) {
    throw new AppError('La foto debe ser JPEG, PNG o WebP', 'INVALID_PACKED_PHOTO_TYPE')
  }
}
