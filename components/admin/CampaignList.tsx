'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import type { Campaign, CampaignHeroMedia } from '@/types/database'
import { getCampaignStatus, getCampaignCountdownText, type CampaignStatus } from '@/lib/utils/campaign_status'
import { CAMPAIGN_TYPE_LABELS } from '@/lib/constants/campaign_types'
import { deleteCampaignAction, toggleCampaignActiveAction } from '@/lib/actions/admin_campaigns_actions'
import CampaignForm from './CampaignForm'
import FormAlert from './FormAlert'
import ConfirmDialog from './ConfirmDialog'
import { formatBogotaDateTime } from '@/lib/utils/bogota_time'

type CampaignListProps = {
  campaigns: Campaign[]
  promotionNamesByCampaign: Record<string, string[]>
  heroMediaByCampaign: Record<string, CampaignHeroMedia[]>
}

// `heading` es el título de sección que agrupa las cards por estado
// derivado de fechas (ver getCampaignStatus). El grupo "active" no lleva
// heading: con el botón manual Activa/Inactiva ya presente en cada card
// (ver handleToggleActive), un encabezado "Activa" justo debajo del título
// "Campañas" era redundante.
const STATUS_GROUPS: { status: CampaignStatus; heading: string | null }[] = [
  { status: 'active', heading: null },
  { status: 'scheduled', heading: 'Programadas' },
  { status: 'ended', heading: 'Finalizadas' },
]

// "normal" (base permanente de la tienda) nunca tiene starts_at/ends_at
// (ver campaigns_normal_dates_null en BD) — se muestra su duración
// indefinida en vez de intentar formatear fechas que no existen.
function formatWindow(campaign: Campaign): string {
  if (campaign.campaign_type === 'normal') return 'Permanente mientras esté activa'
  const starts = formatBogotaDateTime(campaign.starts_at as string)
  const ends = formatBogotaDateTime(campaign.ends_at as string)
  return `${starts} → ${ends}`
}

export default function CampaignList({ campaigns, promotionNamesByCampaign, heroMediaByCampaign }: CampaignListProps) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [isDeleting, startDeleteTransition] = useTransition()
  const [, startToggleTransition] = useTransition()

  // Mismo patrón que PromotionList.handleToggleActive: interruptor manual
  // que no toca starts_at/ends_at, ver setCampaignActive en
  // campaigns_service.ts.
  function handleToggleActive(campaign: Campaign) {
    setError('')
    setPendingId(campaign.id)
    startToggleTransition(async () => {
      const result = await toggleCampaignActiveAction(campaign.id, !campaign.is_active)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  function handleDelete(id: string) {
    setError('')
    startDeleteTransition(async () => {
      const result = await deleteCampaignAction(id)
      if (result.error) {
        setError(result.error)
        setDeletingId(null)
        return
      }
      setDeletingId(null)
      router.refresh()
    })
  }

  const now = new Date()
  const grouped = STATUS_GROUPS.map(({ status, heading }) => ({
    status,
    heading,
    items: campaigns.filter((campaign) => getCampaignStatus(campaign, now) === status),
  }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Campañas</h1>
        {!creating && (
          <button
            type="button"
            onClick={() => { setCreating(true); setEditingId(null) }}
            aria-label="Nueva campaña"
            className="flex items-center gap-2 bg-black text-white p-2 sm:px-4 sm:py-2 rounded-lg text-sm hover:bg-gray-800 transition"
          >
            <Plus size={16} />
            <span className="hidden sm:inline">Nueva campaña</span>
          </button>
        )}
      </div>

      {error && <FormAlert error={error} />}

      {creating && <CampaignForm mode="create" onDone={() => setCreating(false)} />}

      {campaigns.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay campañas aún
        </div>
      ) : (
        grouped.map(({ status, heading, items }) => (
          items.length > 0 && (
            <div key={status} className="flex flex-col gap-3">
              {heading && <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">{heading}</h2>}

              <div className="flex flex-col gap-4">
                {items.map((campaign) => {
                  const promotionNames = promotionNamesByCampaign[campaign.id] ?? []
                  const promotionCount = promotionNames.length

                  return (
                    <div key={campaign.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
                      {editingId === campaign.id ? (
                        <CampaignForm
                          mode="edit"
                          campaign={campaign}
                          heroMedia={heroMediaByCampaign[campaign.id] ?? []}
                          onDone={() => setEditingId(null)}
                        />
                      ) : (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold">{campaign.name}</p>
                            </div>
                            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{CAMPAIGN_TYPE_LABELS[campaign.campaign_type]}</p>
                            <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 mt-1">Vigencia: {formatWindow(campaign)}</p>
                            {campaign.campaign_type !== 'normal' && (
                              <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 mt-1">Texto del contador: &ldquo;{getCampaignCountdownText(campaign)}&rdquo;</p>
                            )}
                            {promotionCount > 0 && (
                              <p className="text-sm text-gray-700 dark:text-gray-300 mt-1 break-words">
                                {promotionCount} promoción{promotionCount === 1 ? '' : 'es'} asociada{promotionCount === 1 ? '' : 's'}: {promotionNames.join(', ')}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleActive(campaign)}
                              disabled={pendingId === campaign.id}
                              className={`text-xs px-3 py-1 rounded-full transition disabled:opacity-50 ${
                                campaign.is_active
                                  ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/70'
                                  : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                              }`}
                            >
                              {campaign.is_active ? 'Activa' : 'Inactiva'}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingId(campaign.id); setCreating(false) }}
                              className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                            >
                              <Pencil size={14} />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingId(campaign.id)}
                              className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
                            >
                              <Trash2 size={14} />
                              Eliminar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        ))
      )}

      {(() => {
        const deletingCampaign = campaigns.find((c) => c.id === deletingId)
        if (!deletingCampaign) return null

        const promotionCount = (promotionNamesByCampaign[deletingCampaign.id] ?? []).length
        const description = promotionCount > 0
          ? `Esta campaña tiene ${promotionCount} promoción${promotionCount === 1 ? '' : 'es'} asociada${promotionCount === 1 ? '' : 's'}. Al eliminarla, esas promociones NO se borran: solo quedan sin campaña y siguen funcionando normalmente. Esta acción no se puede deshacer.`
          : '¿Está seguro de eliminar esta campaña? Esta acción no se puede deshacer.'

        return (
          <ConfirmDialog
            open
            title={`Eliminar "${deletingCampaign.name}"`}
            description={description}
            confirmLabel="Eliminar"
            danger
            pending={isDeleting}
            onCancel={() => setDeletingId(null)}
            onConfirm={() => handleDelete(deletingCampaign.id)}
          />
        )
      })()}
    </div>
  )
}
