'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Star, Trash2, Upload } from 'lucide-react'
import type { TshirtImage } from '@/types/database'
import {
  addTshirtImageAction,
  deleteTshirtImageAction,
  setMainImageAction,
} from '@/lib/actions/admin_tshirts_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import ImageLightbox from '@/components/ui/ImageLightbox'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type TshirtImagesManagerProps = {
  tshirtId: string
  images: TshirtImage[]
}

type OptimisticPreview = {
  tempId: string
  url: string
}

// Componente compartido por creación (una vez ya existe la fila, ver
// /admin/camisetas/[id]) y edición — misma lógica de subida/eliminación que
// tenía ImageManager, solo con la distribución nueva: principal a la
// izquierda, adicionales en un carrusel a la derecha, y vista ampliada
// (ImageLightbox) al hacer click en cualquiera de las dos.
export default function TshirtImagesManager({ tshirtId, images }: TshirtImagesManagerProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [isPending, startTransition] = useTransition()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [optimistic, setOptimistic] = useState<OptimisticPreview[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const sorted = [...images].sort((a, b) => a.sequence - b.sequence)
  const main = sorted[0] ?? null
  const rest = sorted.slice(1)

  function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    setState({})
    setUploading(true)

    const previews = files.map((file) => ({
      tempId: crypto.randomUUID(),
      url: URL.createObjectURL(file),
      file,
    }))
    setOptimistic((prev) => [...prev, ...previews])

    startTransition(async () => {
      const supabase = createClient()

      for (const preview of previews) {
        try {
          const { url } = await uploadTshirtImage(supabase, tshirtId, preview.file)
          const result = await addTshirtImageAction(tshirtId, url)
          if (result.error) {
            setState(result)
            break
          }
        } catch (err) {
          setState({ error: err instanceof AppError ? err.message : 'Ocurrió un error al subir la imagen' })
          break
        }
      }

      previews.forEach((preview) => URL.revokeObjectURL(preview.url))
      setOptimistic((prev) => prev.filter((p) => !previews.some((added) => added.tempId === p.tempId)))
      setUploading(false)
      router.refresh()
    })
  }

  function handleSetMain(imageId: string) {
    setPendingId(imageId)
    startTransition(async () => {
      const result = await setMainImageAction(tshirtId, imageId)
      setPendingId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  function handleDelete(imageId: string) {
    const image = images.find((img) => img.id === imageId)
    if (!image) return

    setPendingId(imageId)
    startTransition(async () => {
      const result = await deleteTshirtImageAction(imageId, image.url, tshirtId)
      setPendingId(null)
      setConfirmDeleteId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  return (
    <div className="bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold">Imágenes</h2>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1 text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition disabled:opacity-50"
        >
          <Upload size={14} /> {uploading ? 'Subiendo...' : 'Subir imágenes'}
        </button>
        <input ref={inputRef} type="file" accept="image/*" multiple onChange={handleFiles} className="hidden" />
      </div>

      <FormAlert error={state.error} success={state.success} />

      {!main && optimistic.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">Sin imágenes todavía</p>
      ) : (
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          {main && (
            <div className="shrink-0">
              <div className="relative w-40 h-40">
                <Image
                  src={main.url}
                  alt=""
                  fill
                  className="object-cover rounded-xl cursor-pointer"
                  onClick={() => setLightboxSrc(main.url)}
                />
                {pendingId === main.id && (
                  <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 text-black dark:text-gray-100 flex items-center justify-center text-xs rounded-xl">
                    Procesando...
                  </div>
                )}
                <span className="absolute top-2 left-2 bg-black text-white text-[10px] px-2 py-1 rounded-full">
                  Principal
                </span>
                <button
                  type="button"
                  disabled={pendingId === main.id || uploading || images.length <= 2}
                  title={images.length <= 2 ? 'Se requieren al menos 2 imágenes (principal y secundaria)' : undefined}
                  onClick={() => setConfirmDeleteId(main.id)}
                  className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0">
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">Adicionales</p>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {rest.map((image, index) => {
                const busy = pendingId === image.id
                // La primera "adicional" (sequence 1) es la imagen
                // secundaria obligatoria — mismo criterio que main/rest[0]
                // en el resto de la tarjeta: nunca se puede borrar hasta
                // dejar menos de 2 imágenes en total.
                const isSecondary = index === 0
                return (
                  <div key={image.id} className="relative w-24 h-24 shrink-0">
                    <Image
                      src={image.url}
                      alt=""
                      fill
                      className="object-cover rounded-xl cursor-pointer"
                      onClick={() => setLightboxSrc(image.url)}
                    />
                    {isSecondary && (
                      <span className="absolute top-1 left-1 bg-black text-white text-[9px] px-1.5 py-0.5 rounded-full">
                        Secundaria
                      </span>
                    )}
                    {busy && (
                      <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 text-black dark:text-gray-100 flex items-center justify-center text-[10px] rounded-xl">
                        Procesando...
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={busy || uploading}
                      onClick={() => handleSetMain(image.id)}
                      title="Usar como principal"
                      className="absolute bottom-1 left-1 bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-gray-100 rounded-full p-1 disabled:opacity-30 transition"
                    >
                      <Star size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || uploading || (isSecondary && images.length <= 2)}
                      title={isSecondary && images.length <= 2 ? 'Se requieren al menos 2 imágenes (principal y secundaria)' : undefined}
                      onClick={() => setConfirmDeleteId(image.id)}
                      className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )
              })}

              {optimistic.map((preview) => (
                <div key={preview.tempId} className="relative w-24 h-24 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview.url} alt="" className="w-24 h-24 object-cover rounded-xl" />
                  <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 text-black dark:text-gray-100 flex items-center justify-center text-[10px] rounded-xl">
                    Subiendo...
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
                className="w-24 h-24 shrink-0 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-400 hover:text-black dark:hover:text-gray-200 transition disabled:opacity-50"
              >
                <Upload size={18} />
                <span className="text-[10px]">Agregar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Eliminar imagen"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
      />
    </div>
  )
}
