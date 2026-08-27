'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import Modal from './Modal'
import FormAlert from './FormAlert'
import ConfirmDialog from './ConfirmDialog'
import DiscountCodeForm from './DiscountCodeForm'
import type { AdminDiscountCode } from '@/types/database'
import { setDiscountCodeActiveAction, deleteDiscountCodeAction } from '@/lib/actions/admin_discount_codes_actions'

// Admin -> Promociones -> "Cupones de Descuento" (requisitos 5, 6, 8, 9,
// 10). Mismo cascarón (Modal) y mismo lenguaje visual que
// NewsletterDiscountModal / PromotionList: nada nuevo.
//
// La lista llega como prop desde app/admin/promociones/page.tsx
// (listDiscountCodes server-side, createAdminClient); tras cualquier
// mutación se hace router.refresh() para releerla — la base de datos es la
// única fuente de verdad (requisito 12), la UI solo la refleja. En
// particular, "Activo/Inactivo" muestra discount_codes.active tal cual: el
// rechazo real de un cupón inactivo en el checkout lo hace
// evaluate_discount_code (reutilizada por validate_discount_code y
// prepare_wompi_payment), nunca este componente.

type View = 'list' | 'create' | { edit: AdminDiscountCode }

type DiscountCodesModalProps = {
  codes: AdminDiscountCode[]
  onClose: () => void
}

export default function DiscountCodesModal({ codes, onClose }: DiscountCodesModalProps) {
  const router = useRouter()
  const [view, setView] = useState<View>('list')
  const [error, setError] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<AdminDiscountCode | null>(null)
  const [, startTransition] = useTransition()
  const [isDeleting, startDeleteTransition] = useTransition()

  function handleToggleActive(code: AdminDiscountCode) {
    setError('')
    setPendingId(code.id)
    startTransition(async () => {
      const result = await setDiscountCodeActiveAction(code.id, !code.active)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  function handleConfirmDelete() {
    if (!deleting) return
    // Con redenciones históricas no se borra nada (requisito 9): el diálogo
    // solo informa y se cierra con "Entendido".
    if (deleting.has_redemptions) {
      setDeleting(null)
      return
    }
    setError('')
    startDeleteTransition(async () => {
      const result = await deleteDiscountCodeAction(deleting.id)
      if (result.error) {
        setError(result.error)
        setDeleting(null)
        return
      }
      setDeleting(null)
      router.refresh()
    })
  }

  function handleSaved() {
    setView('list')
    router.refresh()
  }

  if (view === 'create' || typeof view === 'object') {
    const editing = typeof view === 'object' ? view.edit : undefined
    return (
      <Modal open title={editing ? 'Editar cupón' : 'Nuevo cupón'} size="lg" onClose={onClose}>
        <DiscountCodeForm
          mode={editing ? 'edit' : 'create'}
          code={editing}
          onCancel={() => setView('list')}
          onSaved={handleSaved}
        />
      </Modal>
    )
  }

  return (
    <>
      <Modal
        open
        title="Cupones de Descuento"
        size="lg"
        onClose={onClose}
        footer={
          <button
            type="button"
            onClick={() => { setError(''); setView('create') }}
            aria-label="Crear cupón"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black text-white hover:bg-gray-800 transition"
          >
            <Plus size={18} />
          </button>
        }
      >
        <FormAlert error={error} />

        {codes.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 py-8 text-center">No hay cupones de descuento aún.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {codes.map((code) => (
              <li
                key={code.id}
                className="flex items-center justify-between gap-3 rounded-xl border dark:border-gray-800 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold tracking-wide truncate">{code.code}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {code.discount_type === 'percentage'
                      ? `${code.discount_value}%`
                      : `$${code.discount_value.toLocaleString('es-CO')}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(code)}
                    disabled={pendingId === code.id}
                    className={`text-xs px-3 py-1 rounded-full transition disabled:opacity-50 ${
                      code.active
                        ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/70'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {code.active ? 'Activo' : 'Inactivo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setError(''); setView({ edit: code }) }}
                    aria-label={`Editar ${code.code}`}
                    className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(code)}
                    aria-label={`Eliminar ${code.code}`}
                    className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {deleting && (
        <ConfirmDialog
          open
          title={`Eliminar "${deleting.code}"`}
          description={
            deleting.has_redemptions
              ? 'Este cupón ya tiene compras asociadas, por lo que no puede eliminarse (el histórico de redenciones debe conservarse). Desactívalo para que no pueda volver a usarse.'
              : '¿Estás seguro de que deseas eliminar este cupón?'
          }
          confirmLabel={deleting.has_redemptions ? 'Entendido' : 'Eliminar'}
          cancelLabel="Cancelar"
          danger={!deleting.has_redemptions}
          pending={isDeleting}
          onCancel={() => setDeleting(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </>
  )
}
