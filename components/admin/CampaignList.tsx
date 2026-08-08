'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import type { Campaign } from '@/types/database'
import { getCampaignStatus, getCampaignHomeMessage, type CampaignStatus } from '@/lib/utils/campaign_status'
import { CAMPAIGN_TYPE_LABELS } from '@/lib/constants/campaign_types'
import { deleteCampaignAction } from '@/lib/actions/admin_campaigns_actions'
import CampaignForm from './CampaignForm'
import FormAlert from './FormAlert'
import ConfirmDialog from './ConfirmDialog'

type CampaignListProps = {
  campaigns: Campaign[]
  promotionCountByCampaign: Record<string, number>
}

const STATUS_GROUPS: { status: CampaignStatus; title: string }[] = [
  { status: 'active', title: 'Activa' },
  { status: 'scheduled', title: 'Programadas' },
  { status: 'ended', title: 'Finalizadas' },
]

const STATUS_BADGE: Record<CampaignStatus, string> = {
  active: 'bg-green-50 text-green-700',
  scheduled: 'bg-blue-50 text-blue-700',
  ended: 'bg-gray-100 text-gray-500',
}

function formatWindow(campaign: Campaign): string {
  const starts = new Date(campaign.starts_at).toLocaleString('es-CO')
  const ends = new Date(campaign.ends_at).toLocaleString('es-CO')
  return `${starts} → ${ends}`
}

export default function CampaignList({ campaigns, promotionCountByCampaign }: CampaignListProps) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [isDeleting, startDeleteTransition] = useTransition()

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
  const grouped = STATUS_GROUPS.map(({ status, title }) => ({
    status,
    title,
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
            className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
          >
            <Plus size={16} />
            Nueva campaña
          </button>
        )}
      </div>

      {error && <FormAlert error={error} />}

      {creating && <CampaignForm mode="create" onDone={() => setCreating(false)} />}

      {campaigns.length === 0 ? (
        <div className="bg-white rounded-2xl border px-6 py-12 text-center text-gray-400">
          No hay campañas aún
        </div>
      ) : (
        grouped.map(({ status, title, items }) => (
          items.length > 0 && (
            <div key={status} className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">{title}</h2>

              <div className="flex flex-col gap-4">
                {items.map((campaign) => {
                  const promotionCount = promotionCountByCampaign[campaign.id] ?? 0

                  return (
                    <div key={campaign.id} className="bg-white rounded-2xl border p-6">
                      {editingId === campaign.id ? (
                        <CampaignForm mode="edit" campaign={campaign} onDone={() => setEditingId(null)} />
                      ) : (
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-semibold">{campaign.name}</p>
                              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_BADGE[status]}`}>
                                {title === 'Programadas' ? 'Programada' : title}
                              </span>
                            </div>
                            <p className="text-sm text-gray-600 mt-1">{CAMPAIGN_TYPE_LABELS[campaign.campaign_type]}</p>
                            <p className="text-xs text-gray-400 mt-1">Vigencia: {formatWindow(campaign)}</p>
                            <p className="text-xs text-gray-400 mt-1">Texto en Home: &ldquo;{getCampaignHomeMessage(campaign)}&rdquo;</p>
                            {promotionCount > 0 && (
                              <p className="text-xs text-gray-400 mt-1">
                                {promotionCount} promoción{promotionCount === 1 ? '' : 'es'} asociada{promotionCount === 1 ? '' : 's'}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => { setEditingId(campaign.id); setCreating(false) }}
                              className="flex items-center gap-1 text-sm text-gray-500 hover:text-black transition"
                            >
                              <Pencil size={14} />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingId(campaign.id)}
                              className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-600 transition"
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

        const promotionCount = promotionCountByCampaign[deletingCampaign.id] ?? 0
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
