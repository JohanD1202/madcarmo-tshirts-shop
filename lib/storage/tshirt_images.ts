import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'

const BUCKET = 'images'
const PUBLIC_PATH_MARKER = `/object/public/${BUCKET}/`
const MAX_FILE_SIZE = 5 * 1024 * 1024

export function assertValidImageFile(file: File): void {
  if (!file.type.startsWith('image/')) {
    throw new AppError('El archivo debe ser una imagen', 'INVALID_FILE')
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new AppError('La imagen no puede superar 5MB', 'FILE_TOO_LARGE')
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9.\-_]/g, '-')
}

export async function uploadTshirtImage(tshirtId: string, file: File): Promise<string> {
  assertValidImageFile(file)

  const supabase = await createClient()
  const path = `tshirts/${tshirtId}/${Date.now()}-${sanitizeFileName(file.name)}`

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, file)

  if (uploadError) {
    throw new AppError(uploadError.message, 'UPLOAD_FAILED')
  }

  const { data: { publicUrl } } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(path)

  return publicUrl
}

// Best-effort: si el objeto de Storage ya no existe o la policy de DELETE
// no está habilitada, no debe impedir borrar la fila en la base de datos.
export async function deleteStorageObjectByUrl(url: string): Promise<void> {
  const markerIndex = url.indexOf(PUBLIC_PATH_MARKER)
  if (markerIndex === -1) return

  const path = url.slice(markerIndex + PUBLIC_PATH_MARKER.length)
  if (!path) return

  const supabase = await createClient()
  await supabase.storage.from(BUCKET).remove([path])
}
