'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Pencil, GripVertical, Move } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Cap } from '@/types/database'
import { reorderCapsSubsetAction, moveCapToPositionAction, deleteCapAction } from '@/lib/actions/admin_caps_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import DeleteProductButton from './DeleteProductButton'
import MoveTshirtDialog from './MoveTshirtDialog'
import BulkCapActionsBar from './BulkCapActionsBar'
import FormAlert from './FormAlert'
import SortableRow from './SortableRow'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import CapVisibilityToggle from './CapVisibilityToggle'
import ImageLightbox from '@/components/ui/ImageLightbox'

type CapListProps = {
  caps: Cap[]
  ranksById: Record<string, number>
  totalCount: number
  fromParam: string
}

// Mismo componente que TshirtList (ver ese componente para el razonamiento
// completo de cada patrón: drag & drop cross-página, selección múltiple,
// reset de selección por conjunto de ids visibles), reducido a las columnas
// que Gorras realmente tiene (sin selector de color, sin promociones).
// MoveTshirtDialog/TshirtReferenceBadge se reutilizan tal cual: ninguno de
// los dos depende de nada específico de camisetas (ver esos componentes).
export default function CapList({ caps, ranksById, totalCount, fromParam }: CapListProps) {
  const router = useRouter()
  const [moveTarget, setMoveTarget] = useState<Cap | null>(null)
  const [moveError, setMoveError] = useState('')
  const [isMoving, startMoveTransition] = useTransition()
  // Imagen ampliada al hacer click en la foto (tabla de escritorio y card
  // de móvil) — reutiliza el visor centralizado ImageLightbox.
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)

  const { items, handleDragEnd, error: reorderError } = useDragReorder(caps, reorderCapsSubsetAction)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const idsKey = caps.map((cap) => cap.id).join(',')
  const [prevIdsKey, setPrevIdsKey] = useState(idsKey)
  if (idsKey !== prevIdsKey) {
    setPrevIdsKey(idsKey)
    setSelectedIds(new Set())
  }

  const allSelected = items.length > 0 && items.every((cap) => selectedIds.has(cap.id))
  const selectedCaps = items
    .filter((cap) => selectedIds.has(cap.id))
    .map((cap) => ({ id: cap.id, is_visible: cap.is_visible }))

  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(items.map((cap) => cap.id)))
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const editSelectedHref = `/admin/gorras/edicion-masiva?ids=${encodeURIComponent(Array.from(selectedIds).join(','))}&from=${fromParam}`

  function handleMoveConfirm(position: number) {
    if (!moveTarget) return
    setMoveError('')
    startMoveTransition(async () => {
      const result = await moveCapToPositionAction(moveTarget.id, position)
      if (result.error) {
        setMoveError(result.error)
        return
      }
      setMoveTarget(null)
      router.refresh()
    })
  }

  function renderRowContent(cap: Cap) {
    return (
      <>
        <td className="px-6 py-4">
          <input
            type="checkbox"
            checked={selectedIds.has(cap.id)}
            onChange={() => toggleSelected(cap.id)}
            aria-label={`Seleccionar ${cap.name}`}
          />
        </td>
        <td className="px-6 py-4 text-gray-300 dark:text-gray-600">
          <GripVertical size={16} />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{ranksById[cap.id] ?? '—'}</td>
        <td className="px-6 py-4">
          {cap.cap_images[0] ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoomSrc(cap.cap_images[0].url) }}
              aria-label={`Ampliar imagen de ${cap.name}`}
              className="block cursor-zoom-in"
            >
              <Image
                src={cap.cap_images[0].url}
                alt={cap.name}
                width={48}
                height={48}
                className="w-12 h-12 object-cover rounded-lg"
              />
            </button>
          ) : (
            <div className="w-12 h-12 bg-gray-100 dark:bg-gray-800 rounded-lg" />
          )}
        </td>
        <td className="px-6 py-4">
          <p className="font-medium">{cap.name}</p>
          <TshirtReferenceBadge reference={cap.reference} className="mt-0.5" />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400 font-bold">
          ${cap.price.toLocaleString('es-CO')}
        </td>
        <td className="px-6 py-4">
          <CapVisibilityToggle capId={cap.id} isVisible={cap.is_visible} />
        </td>
        <td className="px-6 py-4">
          <div className="flex items-center justify-end gap-4">
            <button
              type="button"
              onClick={() => { setMoveError(''); setMoveTarget(cap) }}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              <Move size={14} />
              Mover...
            </button>
            <Link
              href={`/admin/gorras/${cap.id}?from=${fromParam}`}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              <Pencil size={14} />
              Editar
            </Link>
            <DeleteProductButton id={cap.id} name={cap.name} entityLabel="gorra" deleteAction={deleteCapAction} />
          </div>
        </td>
      </>
    )
  }

  const tableHead = (
    <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
      <tr>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400 w-8">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleSelectAll}
            aria-label="Seleccionar todas las gorras visibles"
          />
        </th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400 w-8"></th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Orden</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Foto</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Nombre</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Precio</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
        <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
      </tr>
    </thead>
  )

  return (
    <>
      {selectedIds.size > 0 && (
        <BulkCapActionsBar
          selectedCaps={selectedCaps}
          editHref={editSelectedHref}
          onCancel={() => setSelectedIds(new Set())}
          onDeleted={() => setSelectedIds(new Set())}
        />
      )}

      {reorderError && <FormAlert error={reorderError} />}

      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <table className="w-full text-sm">
              {tableHead}
              <tbody>
                {items.map((cap) => (
                  <SortableRow key={cap.id} id={cap.id}>
                    {renderRowContent(cap)}
                  </SortableRow>
                ))}
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {items.map((cap) => (
          <div key={cap.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex gap-4">
            <input
              type="checkbox"
              checked={selectedIds.has(cap.id)}
              onChange={() => toggleSelected(cap.id)}
              aria-label={`Seleccionar ${cap.name}`}
              className="mt-1 shrink-0"
            />
            {cap.cap_images[0] ? (
              <button
                type="button"
                onClick={() => setZoomSrc(cap.cap_images[0].url)}
                aria-label={`Ampliar imagen de ${cap.name}`}
                className="shrink-0 cursor-zoom-in"
              >
                <Image
                  src={cap.cap_images[0].url}
                  alt={cap.name}
                  width={64}
                  height={64}
                  className="w-16 h-16 object-cover rounded-lg"
                />
              </button>
            ) : (
              <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 dark:text-gray-500">#{ranksById[cap.id] ?? '—'}</span>
                <p className="font-medium truncate">{cap.name}</p>
              </div>
              <TshirtReferenceBadge reference={cap.reference} className="mt-0.5" />
              <div className="flex items-center gap-2 mt-1">
                <p className="text-gray-600 dark:text-gray-400 text-sm font-bold">
                  ${cap.price.toLocaleString('es-CO')}
                </p>
                <CapVisibilityToggle capId={cap.id} isVisible={cap.is_visible} />
              </div>

              <div className="flex items-center gap-4 mt-3">
                <button
                  type="button"
                  onClick={() => { setMoveError(''); setMoveTarget(cap) }}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                >
                  <Move size={14} />
                  Mover...
                </button>
                <Link
                  href={`/admin/gorras/${cap.id}?from=${fromParam}`}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                >
                  <Pencil size={14} />
                  Editar
                </Link>
                <DeleteProductButton id={cap.id} name={cap.name} entityLabel="gorra" deleteAction={deleteCapAction} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <MoveTshirtDialog
        open={moveTarget !== null}
        name={moveTarget?.name ?? ''}
        currentPosition={moveTarget ? ranksById[moveTarget.id] ?? 1 : 1}
        totalCount={totalCount}
        pending={isMoving}
        error={moveError}
        onCancel={() => setMoveTarget(null)}
        onConfirm={handleMoveConfirm}
      />

      <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
    </>
  )
}
