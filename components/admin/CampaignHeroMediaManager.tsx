'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import type { CampaignHeroMedia } from '@/types/database'
import {
  addCampaignHeroMediaAction,
  deleteCampaignHeroMediaAction,
  setCampaignHeroPrimaryAction,
} from '@/lib/actions/admin_campaign_hero_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadCampaignHeroMedia } from '@/lib/storage/campaign_hero_media_client'
import { MAX_CAMPAIGN_HERO_MEDIA } from '@/lib/storage/campaign_media_constraints'
import { AppError } from '@/lib/errors/app_error'
import CampaignHeroThumbnail from './CampaignHeroThumbnail'
import ImageLightbox from '@/components/ui/ImageLightbox'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type CampaignHeroMediaManagerProps = {
  campaignId: string
  heroMedia: CampaignHeroMedia[]
}

type OptimisticPreview = { tempId: string; url: string }

// Calcado de TshirtImagesManager.tsx (mismo patrón de subida/eliminación),
// adaptado a imagen+video mezclados y a "principal" como flag (is_primary)
// en vez de posición — ver campaign_hero_media_service.ts. Usado en modo
// edición (persistencia inmediata); el modo creación usa
// CampaignHeroDraftManager (borrador local, ver CampaignForm.tsx).
export default function CampaignHeroMediaManager({ campaignId, heroMedia }: CampaignHeroMediaManagerProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [isPending, startTransition] = useTransition()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [optimistic, setOptimistic] = useState<OptimisticPreview[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<{ url: string; mediaType: 'image' | 'video' } | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})

  const sorted = [...heroMedia].sort((a, b) => a.sequence - b.sequence)
  const atMax = sorted.length >= MAX_CAMPAIGN_HERO_MEDIA
  const remainingSlots = Math.max(0, MAX_CAMPAIGN_HERO_MEDIA - sorted.length)

  function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const allFiles = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (allFiles.length === 0) return

    const files = allFiles.slice(0, remainingSlots)
    setState(
      allFiles.length > files.length
        ? { error: `Solo se subieron ${files.length} archivo(s): una campaña no puede tener más de ${MAX_CAMPAIGN_HERO_MEDIA} Heroes` }
        : {}
    )
    if (files.length === 0) return

    setUploading(true)

    const previews = files.map((file) => ({
      tempId: crypto.randomUUID(),
      url: URL.createObjectURL(file),
      file,
    }))
    setOptimistic((prev) => [...prev, ...previews])

    startTransition(async () => {
      const supabase = createClient()

      // Secuencial (no Promise.all): el orden de subida debe ser
      // determinista, y el primero en insertarse queda como Hero principal
      // automáticamente (ver addCampaignHeroMedia).
      for (const preview of previews) {
        try {
          const { url, mediaType } = await uploadCampaignHeroMedia(supabase, campaignId, preview.file)
          const result = await addCampaignHeroMediaAction(campaignId, mediaType, url)
          if (result.error) {
            setState(result)
            break
          }
        } catch (err) {
          setState({ error: err instanceof AppError ? err.message : 'Ocurrió un error al subir el Hero' })
          break
        }
      }

      previews.forEach((preview) => URL.revokeObjectURL(preview.url))
      setOptimistic((prev) => prev.filter((p) => !previews.some((added) => added.tempId === p.tempId)))
      setUploading(false)
      router.refresh()
    })
  }

  function handleSetPrimary(mediaId: string) {
    setPendingId(mediaId)
    startTransition(async () => {
      const result = await setCampaignHeroPrimaryAction(campaignId, mediaId)
      setPendingId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  function handleDelete(mediaId: string) {
    const media = heroMedia.find((m) => m.id === mediaId)
    if (!media) return

    setPendingId(mediaId)
    startTransition(async () => {
      const result = await deleteCampaignHeroMediaAction(mediaId, media.url)
      setPendingId(null)
      setConfirmDeleteId(null)
      if (result.error) setState(result)
      else router.refresh()
    })
  }

  return (
    <div className="border-t dark:border-gray-800 pt-5 mt-2">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-sm">Hero de campaña</h3>
          <p className="text-xs text-gray-700 dark:text-gray-400 mt-0.5">
            {sorted.length}/{MAX_CAMPAIGN_HERO_MEDIA} — imágenes (.jpg/.png/.webp) o video (.mp4)
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || atMax}
          className="flex items-center gap-1 text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition disabled:opacity-50"
        >
          <Upload size={14} /> {uploading ? 'Subiendo...' : atMax ? 'Máximo alcanzado' : 'Subir'}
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

      <FormAlert error={state.error} success={state.success} />

      {sorted.length === 0 && optimistic.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500 py-4 text-center">
          Sin Hero todavía — se usa el Hero por defecto del Home
        </p>
      ) : (
        <div className="flex gap-3 flex-wrap">
          {sorted.map((media) => (
            <CampaignHeroThumbnail
              key={media.id}
              mediaType={media.media_type}
              url={media.url}
              isPrimary={media.is_primary}
              busy={pendingId === media.id}
              disabled={pendingId === media.id || uploading}
              onSetPrimary={() => handleSetPrimary(media.id)}
              onDelete={() => setConfirmDeleteId(media.id)}
              onExpand={() => setLightbox({ url: media.url, mediaType: media.media_type })}
            />
          ))}

          {optimistic.map((preview) => (
            <div key={preview.tempId} className="relative w-24 h-24 shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.url} alt="" className="w-24 h-24 object-cover" />
              <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 flex items-center justify-center text-[10px] text-black dark:text-gray-100">
                Subiendo...
              </div>
            </div>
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
        pending={isPending}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
      />
    </div>
  )
}
