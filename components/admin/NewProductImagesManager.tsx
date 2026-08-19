'use client'

import { useEffect, useState } from 'react'
import { Upload, X } from 'lucide-react'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'

type SupabaseBrowserClient = ReturnType<typeof createClient>

type Slot = {
  key: string
  url: string | null
  preview: string | null
  uploading: boolean
  // Las dos primeras posiciones (principal + secundaria) son obligatorias y
  // no se pueden quitar — mismo mínimo de 2 imágenes que ya exige
  // TshirtImagesManager/CapImagesManager/ComboImagesManager en edición (ver
  // el `images.length <= 2` que bloquea el botón de borrar ahí).
  required: boolean
}

type NewProductImagesManagerProps = {
  // Ruta en Storage (tshirts/{id}/..., caps/{id}/..., combos/{id}/...) — el
  // id ya generado en el cliente por el formulario, mismo criterio que
  // ProductImageUploadField.
  productId: string
  // uploadTshirtImage / uploadCapImage / uploadComboImage — misma firma en
  // los tres (ver lib/storage/*_images_client.ts).
  uploadFn: (supabase: SupabaseBrowserClient, productId: string, file: File) => Promise<{ url: string }>
  onImagesChange: (urls: string[]) => void
  onUploadingChange: (uploading: boolean) => void
  onError: (message: string) => void
}

function makeSlot(required: boolean): Slot {
  return { key: crypto.randomUUID(), url: null, preview: null, uploading: false, required }
}

// Reemplaza, en modo creación, al bloque "Imagen principal + Imagen
// secundaria" que antes era el único punto de subida de imágenes en
// TshirtForm/CapForm/ComboForm — ahora también permite agregar imágenes
// adicionales ANTES de guardar (antes solo se podía después, ya en
// /admin/{camisetas,gorras,combos}/{id} vía TshirtImagesManager/
// CapImagesManager/ComboImagesManager). No llama ninguna Server Action: no
// existe fila en la base de datos todavía, así que cada imagen sube
// directo a Storage (mismo uploadFn que ya usaba ProductImageUploadField) y
// las URLs viajan como parte del submit del formulario completo — el mismo
// criterio "todo se persiste junto, en un solo Guardar" que ya aplica al
// resto de las secciones nuevas del formulario de creación.
export default function NewProductImagesManager({
  productId,
  uploadFn,
  onImagesChange,
  onUploadingChange,
  onError,
}: NewProductImagesManagerProps) {
  const [slots, setSlots] = useState<Slot[]>(() => [makeSlot(true), makeSlot(true)])
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)

  // Notifica al padre (TshirtForm/CapForm/ComboForm) recién DESPUÉS de que
  // `slots` termina de confirmarse — no dentro del propio updater de
  // setSlots, para no disparar un setState del padre como efecto colateral
  // de calcular el próximo estado (React puede invocar el updater más de
  // una vez, ej. Strict Mode en desarrollo).
  useEffect(() => {
    onImagesChange(slots.filter((s): s is Slot & { url: string } => s.url !== null).map((s) => s.url))
    onUploadingChange(slots.some((s) => s.uploading))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onImagesChange/onUploadingChange son setters de estado del padre (setImageUrls/setUploadingImage), estables entre renders; solo `slots` debe disparar la notificación.
  }, [slots])

  async function handleFile(key: string, file: File) {
    const previewUrl = URL.createObjectURL(file)
    setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, preview: previewUrl, uploading: true, url: null } : s)))

    try {
      const supabase = createClient()
      const { url } = await uploadFn(supabase, productId, file)
      setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, url, uploading: false } : s)))
    } catch (err) {
      onError(err instanceof AppError ? err.message : 'No se pudo subir la imagen')
      setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, preview: null, uploading: false } : s)))
    }
  }

  function handleRemove(key: string) {
    setSlots((prev) => {
      const target = prev.find((s) => s.key === key)
      // Las obligatorias se vacían (vuelven a mostrar el dropzone) en vez de
      // eliminarse de la lista — siempre debe quedar un slot de "Principal"
      // y uno de "Secundaria". Las adicionales sí se quitan por completo.
      return target?.required
        ? prev.map((s) => (s.key === key ? { ...s, url: null, preview: null } : s))
        : prev.filter((s) => s.key !== key)
    })
  }

  function addSlot() {
    setSlots((prev) => [...prev, makeSlot(false)])
  }

  const [main, secondary, ...extra] = slots

  function renderSlot(slot: Slot, label: string, size: 'lg' | 'sm') {
    const dims = size === 'lg' ? 'w-40 h-40' : 'w-24 h-24'
    return (
      <div key={slot.key} className={`relative ${dims} shrink-0`}>
        {slot.preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slot.preview}
              onClick={() => setLightboxSrc(slot.preview)}
              className={`${dims} object-cover rounded-xl cursor-pointer`}
              alt={label}
            />
            {slot.uploading && (
              <div className={`absolute inset-0 bg-white/60 dark:bg-gray-900/60 flex items-center justify-center text-black dark:text-gray-100 rounded-xl ${size === 'lg' ? 'text-xs' : 'text-[10px]'}`}>
                Subiendo...
              </div>
            )}
            <button
              type="button"
              disabled={slot.uploading}
              onClick={() => handleRemove(slot.key)}
              className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
            >
              <X size={12} />
            </button>
          </>
        ) : (
          <label className="cursor-pointer block">
            <div className={`${dims} border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-400 hover:text-black dark:hover:text-gray-200 transition`}>
              <Upload size={size === 'lg' ? 24 : 18} />
              <span className={size === 'lg' ? 'text-xs' : 'text-[10px]'}>{label}</span>
            </div>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) handleFile(slot.key, file)
              }}
            />
          </label>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-6 items-start">
        <div>
          <label className="block text-sm font-medium mb-2">
            Imagen principal <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          {renderSlot(main, 'Subir imagen', 'lg')}
        </div>

        <div className="flex-1 min-w-0">
          <label className="block text-sm font-medium mb-2">
            Imagen secundaria <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">
            Se muestra al pasar el cursor sobre la tarjeta del producto en la tienda.
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {renderSlot(secondary, 'Secundaria', 'sm')}
            {extra.map((slot) => renderSlot(slot, 'Adicional', 'sm'))}
            <button
              type="button"
              onClick={addSlot}
              className="w-24 h-24 shrink-0 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-400 hover:text-black dark:hover:text-gray-200 transition"
            >
              <Upload size={18} />
              <span className="text-[10px]">Agregar</span>
            </button>
          </div>
        </div>
      </div>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  )
}
