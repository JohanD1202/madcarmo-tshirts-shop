import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'
import { IMAGES_BUCKET, IMAGES_PUBLIC_PATH_MARKER } from './image_constraints'

export async function deleteStorageObjectByUrl(url: string): Promise<void> {
  const markerIndex = url.indexOf(IMAGES_PUBLIC_PATH_MARKER)
  if (markerIndex === -1) return

  const path = url.slice(markerIndex + IMAGES_PUBLIC_PATH_MARKER.length)
  if (!path) return

  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(IMAGES_BUCKET).remove([path])

  if (process.env.NODE_ENV !== 'production') {
    console.log('[deleteStorageObjectByUrl] bucket:', IMAGES_BUCKET, 'path:', path)
    console.log('[deleteStorageObjectByUrl] data:', data)
    console.log('[deleteStorageObjectByUrl] error:', error)

    // remove() exige permisos de DELETE y SELECT sobre storage.objects. Si falta
    // el SELECT, Supabase puede devolver error: null con data: [] sin borrar nada.
    if (!error && (data?.length ?? 0) === 0) {
      console.warn('[deleteStorageObjectByUrl] remove() no devolvió error pero data está vacío: el objeto no fue eliminado (posible RLS sin permiso SELECT, o el path/bucket no coincide con ningún objeto existente).')
    }
  }

  if (error) {
    throw new AppError(error.message, 'STORAGE_DELETE_FAILED', error.status)
  }
}
