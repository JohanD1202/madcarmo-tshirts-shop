'use client'

import { useState, useTransition, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2, Mail, Ticket, MoreHorizontal } from 'lucide-react'
import type { Category, Tag, Promotion, Campaign, Gender, AdminDiscountCode } from '@/types/database'
import type { PromotionTargetView } from '@/lib/services/promotions_service'
import { togglePromotionActiveAction, deletePromotionAction } from '@/lib/actions/admin_promotions_actions'
import PromotionForm from './PromotionForm'
import FormAlert from './FormAlert'
import ConfirmDialog from './ConfirmDialog'
import NewsletterDiscountModal from './NewsletterDiscountModal'
import DiscountCodesModal from './DiscountCodesModal'
import { formatBogotaDateTime } from '@/lib/utils/bogota_time'

type PromotionListProps = {
  promotions: Promotion[]
  targetsByPromotion: Record<string, PromotionTargetView[]>
  categories: Category[]
  tags: Tag[]
  genders: Gender[]
  campaigns: Campaign[]
  // Resuelto server-side en app/admin/promociones/page.tsx
  // (getNewsletterDiscountPercentage) — el valor real y actual guardado en
  // newsletter_settings, nunca un default hardcodeado en el cliente.
  newsletterDiscountPercentage: number
  // Catálogo completo de cupones (activos e inactivos), resuelto server-side
  // en app/admin/promociones/page.tsx (listDiscountCodes, createAdminClient).
  // Lo administra DiscountCodesModal; tras cada mutación se hace
  // router.refresh() para releerlo.
  discountCodes: AdminDiscountCode[]
}

function formatDiscount(promotion: Promotion): string {
  if (promotion.discount_type === 'free_shipping') return 'Envío gratis'
  if (promotion.discount_type === 'percentage') return `${promotion.discount_value}% de descuento`
  return `$${promotion.discount_value.toLocaleString('es-CO')} de descuento`
}

// Mismo formato visual que CampaignList.formatWindow (formatBogotaDateTime:
// hora de Bogotá, AM/PM), pero contemplando fechas opcionales: sin fecha de
// cierre nunca caduca por sí sola — ver isPromotionInEffect en
// promotions_service. Sin fecha de inicio, la promoción ya está vigente
// desde el momento en que se creó — se muestra created_at (fecha/hora
// real, nunca un texto genérico como "ahora") para que la vigencia
// mostrada sea siempre un dato real y estable, no relativo al momento en
// que se abre la página.
function formatWindow(promotion: Promotion): string {
  const starts = formatBogotaDateTime(promotion.starts_at ?? promotion.created_at)
  const ends = promotion.ends_at ? formatBogotaDateTime(promotion.ends_at) : 'Sin caducidad'
  return `${starts} → ${ends}`
}

const TARGET_TYPE_LABEL: Record<PromotionTargetView['type'], string> = {
  tshirt: 'Camiseta',
  cap: 'Gorra',
  category: 'Colección',
  tag: 'Etiqueta',
  gender: 'Género',
  combo: 'Combo',
}

// Resumen SOLO LECTURA de "Aplicado a:" del card (ver puntos 4 y 22 de la
// tarea) — nunca editable desde acá; la aplicación se cambia entrando en
// "Editar promoción".
function PromotionAppliedToSummary({ promotion, targets }: { promotion: Promotion; targets: PromotionTargetView[] }) {
  const tshirtRefs = targets.filter((t) => t.type === 'tshirt')
  const capRefs = targets.filter((t) => t.type === 'cap')
  const comboRefs = targets.filter((t) => t.type === 'combo')
  const others = targets.filter((t) => t.type === 'category' || t.type === 'tag' || t.type === 'gender')

  const empty =
    !promotion.applies_to_all_tshirts &&
    !promotion.applies_to_all_caps &&
    !promotion.applies_to_all_combos &&
    targets.length === 0

  return (
    <div className="mt-4 border-t dark:border-gray-800 pt-4">
      <p className="text-sm font-semibold mb-2">Aplicado a:</p>

      {empty ? (
        <p className="text-sm text-gray-700 dark:text-gray-400">Sin aplicación configurada</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {others.map((t) => (
            <li key={t.id}>
              <span className="text-gray-400 dark:text-gray-500 mr-2">{TARGET_TYPE_LABEL[t.type]}</span>
              {t.name}
            </li>
          ))}

          {promotion.applies_to_all_tshirts ? (
            <li>
              <span className="text-gray-400 dark:text-gray-500 mr-2">Camiseta</span>
              Todas las camisetas
            </li>
          ) : (
            tshirtRefs.map((t) => (
              <li key={t.id}>
                <span className="text-gray-400 dark:text-gray-500 mr-2">Camiseta</span>
                {t.name} <span className="text-gray-400 dark:text-gray-500">— {t.reference}</span>
              </li>
            ))
          )}

          {promotion.applies_to_all_caps ? (
            <li>
              <span className="text-gray-400 dark:text-gray-500 mr-2">Gorra</span>
              Todas las gorras
            </li>
          ) : (
            capRefs.map((t) => (
              <li key={t.id}>
                <span className="text-gray-400 dark:text-gray-500 mr-2">Gorra</span>
                {t.name} <span className="text-gray-400 dark:text-gray-500">— {t.reference}</span>
              </li>
            ))
          )}

          {promotion.applies_to_all_combos ? (
            <li>
              <span className="text-gray-400 dark:text-gray-500 mr-2">Combo</span>
              Todos los combos
            </li>
          ) : (
            comboRefs.map((t) => (
              <li key={t.id}>
                <span className="text-gray-400 dark:text-gray-500 mr-2">Combo</span>
                {t.name} <span className="text-gray-400 dark:text-gray-500">— {t.reference}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export default function PromotionList({ promotions, targetsByPromotion, categories, tags, genders, campaigns, newsletterDiscountPercentage, discountCodes }: PromotionListProps) {
  const campaignById = new Map(campaigns.map((campaign) => [campaign.id, campaign]))
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [newsletterModalOpen, setNewsletterModalOpen] = useState(false)
  const [discountCodesModalOpen, setDiscountCodesModalOpen] = useState(false)
  const [error, setError] = useState('')
  const [isDeleting, startDeleteTransition] = useTransition()
  const [, startTransition] = useTransition()
  // Menú de acciones para MÓVIL (`md:hidden`): agrupa las mismas 3 acciones
  // de la cabecera de escritorio (Cupones de Descuento, Newsletter, Nueva
  // promoción) detrás de un disparador, con sus mismos iconos y handlers.
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false)
  const mobileActionsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mobileActionsOpen) return
    function handlePointerDown(event: MouseEvent) {
      if (mobileActionsRef.current && !mobileActionsRef.current.contains(event.target as Node)) {
        setMobileActionsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileActionsOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [mobileActionsOpen])

  function handleToggleActive(promotion: Promotion) {
    setError('')
    setPendingId(promotion.id)
    startTransition(async () => {
      const result = await togglePromotionActiveAction(promotion.id, !promotion.active)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  function handleDelete(id: string) {
    setError('')
    startDeleteTransition(async () => {
      const result = await deletePromotionAction(id)
      if (result.error) {
        setError(result.error)
        setDeletingId(null)
        return
      }
      setDeletingId(null)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Promociones</h1>

        {/* Escritorio: las 3 acciones en fila */}
        <div className="hidden md:flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDiscountCodesModalOpen(true)}
            className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            <Ticket size={16} />
            Cupones de Descuento
          </button>
          <button
            type="button"
            onClick={() => setNewsletterModalOpen(true)}
            className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            <Mail size={16} />
            Newsletter
          </button>
          {!creating && (
            <button
              type="button"
              onClick={() => { setCreating(true); setEditingId(null) }}
              className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
            >
              <Plus size={16} />
              Nueva promoción
            </button>
          )}
        </div>

        {/* Móvil: mismas 3 acciones agrupadas detrás de un disparador */}
        <div ref={mobileActionsRef} className="relative md:hidden">
          <button
            type="button"
            onClick={() => setMobileActionsOpen((v) => !v)}
            aria-label="Acciones"
            aria-haspopup="menu"
            aria-expanded={mobileActionsOpen}
            className="flex items-center justify-center rounded-lg bg-black text-white p-2 hover:bg-gray-800 transition"
          >
            <MoreHorizontal size={18} />
          </button>

          {mobileActionsOpen && (
            <div
              role="menu"
              className="absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-lg dark:border-gray-800 dark:bg-gray-900"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => { setMobileActionsOpen(false); setDiscountCodesModalOpen(true) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
              >
                <Ticket size={16} />
                Cupones de Descuento
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setMobileActionsOpen(false); setNewsletterModalOpen(true) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
              >
                <Mail size={16} />
                Newsletter
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setMobileActionsOpen(false); setCreating(true); setEditingId(null) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
              >
                <Plus size={16} />
                Nueva promoción
              </button>
            </div>
          )}
        </div>
      </div>

      {newsletterModalOpen && (
        <NewsletterDiscountModal
          currentPercentage={newsletterDiscountPercentage}
          onClose={() => setNewsletterModalOpen(false)}
        />
      )}

      {discountCodesModalOpen && (
        <DiscountCodesModal codes={discountCodes} onClose={() => setDiscountCodesModalOpen(false)} />
      )}

      {error && <FormAlert error={error} />}

      {creating && (
        <PromotionForm
          mode="create"
          campaigns={campaigns}
          categories={categories}
          tags={tags}
          genders={genders}
          onDone={() => setCreating(false)}
        />
      )}

      {promotions.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay promociones aún
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {promotions.map((promotion) => {
            const window = formatWindow(promotion)
            const campaign = promotion.campaign_id ? campaignById.get(promotion.campaign_id) : undefined

            return (
              <div key={promotion.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
                {editingId === promotion.id ? (
                  <PromotionForm
                    mode="edit"
                    promotion={promotion}
                    campaigns={campaigns}
                    categories={categories}
                    tags={tags}
                    genders={genders}
                    initialTargets={targetsByPromotion[promotion.id] ?? []}
                    onDone={() => setEditingId(null)}
                  />
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{promotion.name}</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 whitespace-nowrap">{formatDiscount(promotion)}</p>
                      {promotion.description && (
                        <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">{promotion.description}</p>
                      )}
                      <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 mt-1">Vigencia: {window}</p>
                      {campaign && (
                        <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 mt-1">Campaña: {campaign.name}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(promotion)}
                        disabled={pendingId === promotion.id}
                        className={`text-xs px-3 py-1 rounded-full transition disabled:opacity-50 ${
                          promotion.active
                            ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/70'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                        }`}
                      >
                        {promotion.active ? 'Activa' : 'Inactiva'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEditingId(promotion.id); setCreating(false) }}
                        className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                      >
                        <Pencil size={14} />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingId(promotion.id)}
                        className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
                      >
                        <Trash2 size={14} />
                        Eliminar
                      </button>
                    </div>
                  </div>
                )}

                {editingId !== promotion.id && (
                  <PromotionAppliedToSummary promotion={promotion} targets={targetsByPromotion[promotion.id] ?? []} />
                )}
              </div>
            )
          })}
        </div>
      )}

      {(() => {
        const deletingPromotion = promotions.find((p) => p.id === deletingId)
        if (!deletingPromotion) return null

        const targetCount = (targetsByPromotion[deletingPromotion.id] ?? []).length
        const description = targetCount > 0
          ? `Esta promoción está aplicada a ${targetCount} producto${targetCount === 1 ? '' : 's'}/${targetCount === 1 ? 'colección' : 'colecciones'}. Al eliminarla, esos productos dejarán de mostrar el descuento automáticamente. Esta acción no se puede deshacer.`
          : '¿Está seguro de eliminar esta promoción? Esta acción no se puede deshacer.'

        return (
          <ConfirmDialog
            open
            title={`Eliminar "${deletingPromotion.name}"`}
            description={description}
            confirmLabel="Eliminar"
            danger
            pending={isDeleting}
            onCancel={() => setDeletingId(null)}
            onConfirm={() => handleDelete(deletingPromotion.id)}
          />
        )
      })()}
    </div>
  )
}
