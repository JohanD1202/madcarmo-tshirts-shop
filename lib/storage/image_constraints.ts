import { AppError } from '@/lib/errors/app_error'

// Compartido entre el uploader del navegador y el borrado server-side, para
// que ambos lados usen exactamente las mismas reglas de bucket/tamaño/ruta.
export const IMAGES_BUCKET = 'images'
export const IMAGES_PUBLIC_PATH_MARKER = `/object/public/${IMAGES_BUCKET}/`
export const MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024
export const IMAGE_MAX_DIMENSION = 1600
// Escala 0-1 (API de Canvas), equivalente al quality:80 que usaba sharp (escala 0-100).
export const IMAGE_WEBP_QUALITY = 0.8

export function assertValidImageFile(file: File): void {
  if (!file.type.startsWith('image/')) {
    throw new AppError('El archivo debe ser una imagen', 'INVALID_FILE')
  }
  if (file.size > MAX_IMAGE_FILE_SIZE) {
    throw new AppError('La imagen no puede superar 5MB', 'FILE_TOO_LARGE')
  }
}

export function buildTshirtImagePath(tshirtId: string): string {
  return `tshirts/${tshirtId}/${Date.now()}-${crypto.randomUUID()}.webp`
}

// Mismo bucket/reglas que buildTshirtImagePath, solo cambia el prefijo de
// ruta (ver contexto en 20260827000000_caps_product_type.sql: el bucket
// "images" se reutiliza tal cual para gorras).
export function buildCapImagePath(capId: string): string {
  return `caps/${capId}/${Date.now()}-${crypto.randomUUID()}.webp`
}

// Mismo bucket/reglas, prefijo propio para Combos (ver contexto en
// 20260829000000_combos.sql: el bucket "images" se reutiliza tal cual).
export function buildComboImagePath(comboId: string): string {
  return `combos/${comboId}/${Date.now()}-${crypto.randomUUID()}.webp`
}
