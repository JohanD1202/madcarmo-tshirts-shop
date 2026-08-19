'use client'

import { useState } from 'react'
import { Upload, X } from 'lucide-react'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createClient } from '@/lib/supabase/client'
import { AppError } from '@/lib/errors/app_error'

type SupabaseBrowserClient = ReturnType<typeof createClient>

type ProductImageUploadFieldProps = {
  label: string
  // Ruta en Storage (tshirts/{id}/..., caps/{id}/..., combos/{id}/...) — el
  // id ya generado en el cliente por el formulario (ver TshirtForm/CapForm/
  // ComboForm), mismo criterio en los tres.
  productId: string
  // uploadTshirtImage / uploadCapImage / uploadComboImage — misma firma en
  // los tres (ver lib/storage/*_images_client.ts), así que este componente
  // no necesita saber de qué tipo de producto se trata.
  uploadFn: (supabase: SupabaseBrowserClient, productId: string, file: File) => Promise<{ url: string }>
  onUploaded: (url: string | null) => void
  onUploadingChange: (uploading: boolean) => void
  onError: (message: string) => void
}

// Campo de subida de una sola imagen (principal o secundaria) en el
// formulario de creación de Camisetas/Gorras/Combos — extraído del bloque
// "Imagen principal" que antes estaba triplicado, idéntico salvo el label,
// en TshirtForm/CapForm/ComboForm. Ahora cada uno de esos formularios usa
// este mismo componente dos veces (principal + secundaria) en vez de tener
// el bloque copiado. Sube directo a Storage al elegir el archivo (mismo
// flujo previo a la creación de la fila que ya usaban esos formularios) y
// solo informa la url final al padre — no conserva la url entre renders
// más allá de lo necesario para mostrar la vista previa.
export default function ProductImageUploadField({
  label,
  productId,
  uploadFn,
  onUploaded,
  onUploadingChange,
  onError,
}: ProductImageUploadFieldProps) {
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    onUploaded(null)
    setImagePreview(URL.createObjectURL(file))
    setUploading(true)
    onUploadingChange(true)

    try {
      const supabase = createClient()
      const { url } = await uploadFn(supabase, productId, file)
      onUploaded(url)
    } catch (err) {
      setImagePreview(null)
      onError(err instanceof AppError ? err.message : 'No se pudo subir la imagen')
    } finally {
      setUploading(false)
      onUploadingChange(false)
    }
  }

  function handleRemove() {
    setImagePreview(null)
    onUploaded(null)
  }

  return (
    <div>
      <label className="block text-sm font-medium mb-2">
        {label} <span className="text-red-600 dark:text-red-400">*</span>
      </label>
      {imagePreview ? (
        <div className="relative w-40 h-40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imagePreview}
            onClick={() => setLightboxSrc(imagePreview)}
            className="w-40 h-40 object-cover rounded-xl cursor-pointer"
            alt={label}
          />
          {uploading && (
            <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 flex items-center justify-center text-xs text-black dark:text-gray-100 rounded-xl">
              Subiendo...
            </div>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={handleRemove}
            className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <label className="cursor-pointer">
          <div className="w-40 h-40 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-2 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-400 hover:text-black dark:hover:text-gray-200 transition">
            <Upload size={24} />
            <span className="text-xs">Subir imagen</span>
          </div>
          <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
        </label>
      )}
      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  )
}
