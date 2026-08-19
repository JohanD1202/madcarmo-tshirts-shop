'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { Star, Trash2, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import ImageLightbox from '@/components/ui/ImageLightbox'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

export type DraftImage = { tempId: string; url: string }

type BulkTshirtImagesManagerProps = {
  tshirtId: string
  images: DraftImage[]
  onChange: (next: DraftImage[]) => void
}

// Versión "borrador" de TshirtImagesManager para una tarjeta de Carga
// Masiva: mismo layout (principal a la izquierda, adicionales en carrusel a
// la derecha, estrella para promover una adicional a principal, lightbox al
// hacer click) y misma subida directa a Storage (uploadTshirtImage, el mismo
// util que usa TshirtImagesManager/TshirtForm). La diferencia es que la
// camiseta todavía no existe como fila en la base de datos — igual que la
// imagen principal en TshirtForm (modo creación), que ya sube a Storage
// antes de que exista la fila — así que cada cambio se mantiene en memoria
// (onChange) en vez de llamar a addTshirtImageAction/deleteTshirtImageAction/
// setMainImageAction. images[0] es siempre la principal (mismo criterio que
// TshirtImage.sequence); al presionar "Guardar" en BulkTshirtForm,
// createTshirtsBulkAction inserta todas las imágenes ya subidas de una sola
// vez, en ese mismo orden.
export default function BulkTshirtImagesManager({ tshirtId, images, onChange }: BulkTshirtImagesManagerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [optimistic, setOptimistic] = useState<{ tempId: string; url: string }[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | undefined>()

  const main = images[0] ?? null
  const rest = images.slice(1)

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    setError(undefined)
    setUploading(true)

    const previews = files.map((file) => ({ tempId: crypto.randomUUID(), url: URL.createObjectURL(file), file }))
    setOptimistic((prev) => [...prev, ...previews])

    const supabase = createClient()
    const uploaded: DraftImage[] = []

    for (const preview of previews) {
      try {
        const { url } = await uploadTshirtImage(supabase, tshirtId, preview.file)
        uploaded.push({ tempId: preview.tempId, url })
      } catch (err) {
        setError(err instanceof AppError ? err.message : 'Ocurrió un error al subir la imagen')
        break
      }
    }

    previews.forEach((preview) => URL.revokeObjectURL(preview.url))
    setOptimistic((prev) => prev.filter((p) => !previews.some((added) => added.tempId === p.tempId)))
    setUploading(false)
    if (uploaded.length > 0) onChange([...images, ...uploaded])
  }

  // Igual que TshirtImagesManager.handleSetMain, pero local: mueve la imagen
  // elegida al frente del array (posición 0 = principal).
  function handleSetMain(tempId: string) {
    const target = images.find((img) => img.tempId === tempId)
    if (!target) return
    onChange([target, ...images.filter((img) => img.tempId !== tempId)])
  }

  // Igual que con TshirtImagesManager: eliminar la principal no requiere un
  // caso especial, la siguiente en el array (por orden) pasa a ser principal.
  function handleDelete(tempId: string) {
    onChange(images.filter((img) => img.tempId !== tempId))
    setConfirmDeleteId(null)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-medium">Imágenes</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1 text-xs border dark:border-gray-700 rounded-lg px-3 py-1.5 hover:border-black dark:hover:border-gray-100 transition disabled:opacity-50"
        >
          <Upload size={12} /> {uploading ? 'Subiendo...' : 'Agregar imágenes'}
        </button>
        <input ref={inputRef} type="file" accept="image/*" multiple onChange={handleFiles} className="hidden" />
      </div>

      <FormAlert error={error} />

      <div className="flex gap-3 items-start flex-wrap">
        {main && (
          <div className="relative w-20 h-20 shrink-0">
            <Image
              src={main.url}
              alt=""
              fill
              className="object-cover rounded-xl cursor-pointer"
              onClick={() => setLightboxSrc(main.url)}
            />
            <span className="absolute top-1 left-1 bg-black text-white text-[9px] px-1.5 py-0.5 rounded-full">
              Principal
            </span>
            <button
              type="button"
              disabled={images.length <= 2}
              title={images.length <= 2 ? 'Se requieren al menos 2 imágenes (principal y secundaria)' : undefined}
              onClick={() => setConfirmDeleteId(main.tempId)}
              className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
            >
              <Trash2 size={10} />
            </button>
          </div>
        )}

        {rest.map((image, index) => {
          // La primera "adicional" (índice 0 del array de adicionales) es
          // la imagen secundaria obligatoria — mismo criterio que
          // TshirtImagesManager: nunca se puede borrar hasta dejar menos de
          // 2 imágenes en total.
          const isSecondary = index === 0
          return (
            <div key={image.tempId} className="relative w-20 h-20 shrink-0">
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
              <button
                type="button"
                onClick={() => handleSetMain(image.tempId)}
                title="Usar como principal"
                className="absolute bottom-1 left-1 bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-gray-100 rounded-full p-1 transition"
              >
                <Star size={10} />
              </button>
              <button
                type="button"
                disabled={isSecondary && images.length <= 2}
                title={isSecondary && images.length <= 2 ? 'Se requieren al menos 2 imágenes (principal y secundaria)' : undefined}
                onClick={() => setConfirmDeleteId(image.tempId)}
                className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
              >
                <Trash2 size={10} />
              </button>
            </div>
          )
        })}

        {optimistic.map((preview) => (
          <div key={preview.tempId} className="relative w-20 h-20 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.url} alt="" className="w-20 h-20 object-cover rounded-xl" />
            <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 dark:text-gray-100 flex items-center justify-center text-[9px] rounded-xl">
              Subiendo...
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="w-20 h-20 shrink-0 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-100 hover:text-black dark:hover:text-gray-100 transition disabled:opacity-50"
        >
          <Upload size={16} />
          <span className="text-[9px]">Agregar</span>
        </button>
      </div>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Eliminar imagen"
        description="Esta acción no se puede deshacer una vez guardes el lote."
        confirmLabel="Eliminar"
        danger
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
      />
    </div>
  )
}
