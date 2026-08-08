import { AppError } from '@/lib/errors/app_error'

// Bucket dedicado del Hero de campaña (ver
// supabase/migrations/20260813010000_campaign_media_storage_bucket.sql) —
// no reutiliza IMAGES_BUCKET, ver comentario en esa migración.
export const CAMPAIGN_MEDIA_BUCKET = 'campaign-media'
export const CAMPAIGN_MEDIA_PUBLIC_PATH_MARKER = `/object/public/${CAMPAIGN_MEDIA_BUCKET}/`

// Mismo límite que las imágenes de camiseta (ver MAX_IMAGE_FILE_SIZE en
// image_constraints.ts) — igual criterio, contenido igual de comprimible.
export const MAX_HERO_IMAGE_FILE_SIZE = 5 * 1024 * 1024
export const MAX_HERO_VIDEO_FILE_SIZE = 20 * 1024 * 1024

// Mayor que IMAGE_MAX_DIMENSION (1600, para thumbnails de producto): el
// Hero se muestra a pantalla completa (ver HeroSection.tsx), necesita más
// resolución.
export const HERO_IMAGE_MAX_DIMENSION = 1920
export const HERO_IMAGE_WEBP_QUALITY = 0.8

export function assertValidHeroImageFile(file: File): void {
  if (!file.type.startsWith('image/')) {
    throw new AppError('El archivo debe ser una imagen', 'INVALID_FILE')
  }
  if (file.size > MAX_HERO_IMAGE_FILE_SIZE) {
    throw new AppError('La imagen no puede superar 5MB', 'FILE_TOO_LARGE')
  }
}

export function assertValidHeroVideoFile(file: File): void {
  if (file.type !== 'video/mp4') {
    throw new AppError('El video debe ser un archivo .mp4', 'INVALID_FILE')
  }
  if (file.size > MAX_HERO_VIDEO_FILE_SIZE) {
    throw new AppError('El video no puede superar 20MB', 'FILE_TOO_LARGE')
  }
}

export function buildCampaignHeroMediaPath(campaignId: string, extension: 'webp' | 'mp4'): string {
  return `hero/${campaignId}/${Date.now()}-${crypto.randomUUID()}.${extension}`
}
