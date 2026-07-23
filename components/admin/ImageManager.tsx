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
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type ImageManagerProps = {
  tshirtId: string
  images: TshirtImage[]
}

type OptimisticPreview = {
  tempId: string
  url: string
}

export default function ImageManager({ tshirtId, images }: ImageManagerProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [isPending, startTransition] = useTransition()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [optimistic, setOptimistic] = useState<OptimisticPreview[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const sorted = [...images].sort((a, b) => a.sequence - b.sequence)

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
    <div className="bg-white rounded-2xl border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold">Imágenes</h2>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1 text-sm border rounded-lg px-3 py-2 hover:border-black transition disabled:opacity-50"
        >
          <Upload size={14} /> {uploading ? 'Subiendo...' : 'Subir imágenes'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFiles}
          className="hidden"
        />
      </div>

      <FormAlert error={state.error} success={state.success} />

      {sorted.length === 0 && optimistic.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">Sin imágenes todavía</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {sorted.map((image) => {
            const isMain = image.sequence === 0
            const busy = pendingId === image.id

            return (
              <div key={image.id} className="relative">
                <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-gray-100 border">
                  <Image src={image.url} alt="" fill className="object-cover" />
                  {busy && (
                    <div className="absolute inset-0 bg-white/60 flex items-center justify-center text-xs">
                      Procesando...
                    </div>
                  )}
                  {isMain && (
                    <span className="absolute top-2 left-2 bg-black text-white text-[10px] px-2 py-1 rounded-full">
                      Principal
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between mt-2">
                  <button
                    type="button"
                    disabled={isMain || busy || uploading}
                    onClick={() => handleSetMain(image.id)}
                    title="Usar como principal"
                    className="text-gray-400 hover:text-black transition disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Star size={16} fill={isMain ? 'currentColor' : 'none'} />
                  </button>

                  <button
                    type="button"
                    disabled={busy || uploading}
                    onClick={() => setConfirmDeleteId(image.id)}
                    className="text-gray-400 hover:text-red-600 transition disabled:opacity-30"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )
          })}

          {optimistic.map((preview) => (
            <div key={preview.tempId} className="relative">
              <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-gray-100 border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview.url} alt="" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center text-xs">
                  Subiendo...
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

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
