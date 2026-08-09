'use client'

import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { uploadCampaignHeroMedia } from '@/lib/storage/campaign_hero_media_client'
import { MAX_CAMPAIGN_HERO_MEDIA } from '@/lib/storage/campaign_media_constraints'
import { AppError } from '@/lib/errors/app_error'
import CampaignHeroThumbnail from './CampaignHeroThumbnail'
import ImageLightbox from '@/components/ui/ImageLightbox'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

export type DraftHeroMedia = {
  tempId: string
  mediaType: 'image' | 'video'
  url: string
}

type CampaignHeroDraftManagerProps = {
  // Generado en CampaignForm antes de crear la campaña (mismo id que usará
  // la fila una vez creada) — solo se usa para la ruta en Storage, ver
  // buildCampaignHeroMediaPath. No existe fila en `campaigns` todavía, así
  // que estos Heroes se suben a Storage pero NO se insertan en
  // campaign_hero_media (el FK a campaigns fallaría) — quedan en estado de
  // React hasta que se envía el formulario (ver CampaignForm handleSubmit).
  campaignId: string
  media: DraftHeroMedia[]
  primaryTempId: string | null
  onChange: (media: DraftHeroMedia[]) => void
  onPrimaryChange: (tempId: string | null) => void
}

// Variante "borrador" de CampaignHeroMediaManager para el modo creación de
// CampaignForm — mismo componente de preview (CampaignHeroThumbnail) y mismo
// pipeline de subida (uploadCampaignHeroMedia), pero sin persistir en BD
// hasta el submit final. Borrar acá solo quita del estado local (no borra el
// archivo ya subido a Storage) — mismo criterio que ya usa TshirtForm al
// quitar la imagen principal antes de guardar.
export default function CampaignHeroDraftManager({
  campaignId,
  media,
  primaryTempId,
  onChange,
  onPrimaryChange,
}: CampaignHeroDraftManagerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<{ url: string; mediaType: 'image' | 'video' } | null>(null)
  const [error, setError] = useState('')

  const atMax = media.length >= MAX_CAMPAIGN_HERO_MEDIA
  const remainingSlots = Math.max(0, MAX_CAMPAIGN_HERO_MEDIA - media.length)

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const allFiles = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (allFiles.length === 0) return

    const files = allFiles.slice(0, remainingSlots)
    setError(
      allFiles.length > files.length
        ? `Solo se subieron ${files.length} archivo(s): una campaña no puede tener más de ${MAX_CAMPAIGN_HERO_MEDIA} Heroes`
        : ''
    )
    if (files.length === 0) return

    setUploading(true)
    const supabase = createClient()
    let current = media

    // Secuencial: mismo motivo que CampaignHeroMediaManager — el orden de
    // subida debe ser determinista.
    for (const file of files) {
      try {
        const { url, mediaType } = await uploadCampaignHeroMedia(supabase, campaignId, file)
        const item: DraftHeroMedia = { tempId: crypto.randomUUID(), mediaType, url }
        current = [...current, item]
        onChange(current)
        if (current.length === 1) onPrimaryChange(item.tempId)
      } catch (err) {
        setError(err instanceof AppError ? err.message : 'Ocurrió un error al subir el Hero')
        break
      }
    }

    setUploading(false)
  }

  function handleDelete(tempId: string) {
    const wasPrimary = tempId === primaryTempId
    const next = media.filter((m) => m.tempId !== tempId)
    onChange(next)
    if (wasPrimary) onPrimaryChange(next[0]?.tempId ?? null)
    setConfirmDeleteId(null)
  }

  return (
    <div className="border-t dark:border-gray-800 pt-5 mt-2">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-sm">
            Hero <span className="text-red-600 dark:text-red-400">*</span>
          </h3>
          <p className="text-xs text-gray-700 dark:text-gray-400 mt-0.5">
            {media.length}/{MAX_CAMPAIGN_HERO_MEDIA} — imágenes (.jpg/.png/.webp) o video (.mp4)
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || atMax}
          className="flex items-center gap-1 text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition disabled:opacity-50"
        >
          <Upload size={14} /> {uploading ? 'Subiendo...' : atMax ? 'Máximo alcanzado' : 'Añadir Hero'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/mp4"
          multiple
          onChange={handleFiles}
          className="hidden"
        />
      </div>

      <FormAlert error={error} />

      {media.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500 py-4 text-center">Añade al menos 1 imagen o video</p>
      ) : (
        <div className="flex gap-3 flex-wrap">
          {media.map((item) => (
            <CampaignHeroThumbnail
              key={item.tempId}
              mediaType={item.mediaType}
              url={item.url}
              isPrimary={item.tempId === primaryTempId}
              disabled={uploading}
              onSetPrimary={() => onPrimaryChange(item.tempId)}
              onDelete={() => setConfirmDeleteId(item.tempId)}
              onExpand={() => setLightbox({ url: item.url, mediaType: item.mediaType })}
            />
          ))}
        </div>
      )}

      <ImageLightbox
        src={lightbox?.url ?? null}
        mediaType={lightbox?.mediaType}
        onClose={() => setLightbox(null)}
      />

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Eliminar Hero"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
      />
    </div>
  )
}
