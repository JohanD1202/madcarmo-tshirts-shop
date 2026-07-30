'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Pencil, GripVertical, Move } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Tshirt } from '@/types/database'
import { reorderTshirtsPageAction, moveTshirtToPositionAction } from '@/lib/actions/admin_tshirts_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import DeleteProductButton from './DeleteProductButton'
import MoveTshirtDialog from './MoveTshirtDialog'
import BulkTshirtActionsBar from './BulkTshirtActionsBar'
import FormAlert from './FormAlert'
import SortableRow from './SortableRow'
import TshirtReferenceBadge from './TshirtReferenceBadge'

type TshirtListProps = {
  tshirts: Tshirt[]
  ranksById: Record<string, number>
  totalCount: number
  pageOffset: number
  // Solo sin filtros/búsqueda/orden activos: el orden manual (drag & drop)
  // opera sobre el catálogo completo ordenado por display_order, así que
  // solo tiene sentido bien definido cuando el listado visible ES ese orden
  // completo (ver reorderTshirtsPage en lib/services/tshirts_service.ts).
  isDefaultView: boolean
  fromParam: string
}

export default function TshirtList({ tshirts, ranksById, totalCount, pageOffset, isDefaultView, fromParam }: TshirtListProps) {
  const router = useRouter()
  const [moveTarget, setMoveTarget] = useState<Tshirt | null>(null)
  const [moveError, setMoveError] = useState('')
  const [isMoving, startMoveTransition] = useTransition()

  const persist = (orderedIds: string[]) => reorderTshirtsPageAction(orderedIds, pageOffset)
  const { items, handleDragEnd, error: reorderError } = useDragReorder(tshirts, persist)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  // Selección múltiple del Dashboard (checkboxes + barra superior, ver
  // BulkTshirtActionsBar) — vive acá porque TshirtList ya es quien conoce el
  // listado visible de la página actual. Se reinicia cada vez que cambia el
  // listado (nueva página, filtro, o tras editar/eliminar en lote) para no
  // arrastrar ids que ya no están en pantalla — ajustado durante el render
  // (patrón "Adjusting some state when a prop changes" de React, ver
  // https://react.dev/learn/you-might-not-need-an-effect) en vez de un
  // useEffect, para no disparar un setState dentro de un efecto.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [prevTshirts, setPrevTshirts] = useState(tshirts)
  if (tshirts !== prevTshirts) {
    setPrevTshirts(tshirts)
    setSelectedIds(new Set())
  }

  const allSelected = items.length > 0 && items.every((camiseta) => selectedIds.has(camiseta.id))

  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(items.map((camiseta) => camiseta.id)))
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const editSelectedHref = `/admin/camisetas/edicion-masiva?ids=${encodeURIComponent(Array.from(selectedIds).join(','))}&from=${fromParam}`

  function handleMoveConfirm(position: number) {
    if (!moveTarget) return
    setMoveError('')
    startMoveTransition(async () => {
      const result = await moveTshirtToPositionAction(moveTarget.id, position)
      if (result.error) {
        setMoveError(result.error)
        return
      }
      setMoveTarget(null)
      router.refresh()
    })
  }

  function renderRowContent(camiseta: Tshirt) {
    return (
      <>
        <td className="px-6 py-4">
          <input
            type="checkbox"
            checked={selectedIds.has(camiseta.id)}
            onChange={() => toggleSelected(camiseta.id)}
            aria-label={`Seleccionar ${camiseta.name}`}
          />
        </td>
        {isDefaultView && (
          <td className="px-6 py-4 text-gray-300">
            <GripVertical size={16} />
          </td>
        )}
        <td className="px-6 py-4 text-gray-600">{ranksById[camiseta.id] ?? '—'}</td>
        <td className="px-6 py-4">
          {camiseta.image[0] ? (
            <Image
              src={camiseta.image[0].url}
              alt={camiseta.name}
              width={48}
              height={48}
              className="w-12 h-12 object-cover rounded-lg"
            />
          ) : (
            <div className="w-12 h-12 bg-gray-100 rounded-lg" />
          )}
        </td>
        <td className="px-6 py-4">
          <p className="font-medium">{camiseta.name}</p>
          <TshirtReferenceBadge reference={camiseta.reference} className="text-xs text-gray-400 mt-0.5" />
        </td>
        <td className="px-6 py-4 text-gray-600">
          ${camiseta.price.toLocaleString('es-CO')}
        </td>
        <td className="px-6 py-4">
          {camiseta.is_visible ? (
            <span className="text-xs px-2 py-1 rounded-full bg-green-50 text-green-700">Visible</span>
          ) : (
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-500">Oculta</span>
          )}
        </td>
        <td className="px-6 py-4">
          <div className="flex items-center justify-end gap-4">
            <button
              type="button"
              onClick={() => { setMoveError(''); setMoveTarget(camiseta) }}
              className="flex items-center gap-1 text-gray-500 hover:text-black transition"
            >
              <Move size={14} />
              Mover...
            </button>
            <Link
              href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
              className="flex items-center gap-1 text-gray-500 hover:text-black transition"
            >
              <Pencil size={14} />
              Editar
            </Link>
            <DeleteProductButton id={camiseta.id} name={camiseta.name} />
          </div>
        </td>
      </>
    )
  }

  const tableHead = (
    <thead className="border-b bg-gray-50">
      <tr>
        <th className="text-left px-6 py-4 font-medium text-gray-500 w-8">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleSelectAll}
            aria-label="Seleccionar todas las camisetas visibles"
          />
        </th>
        {isDefaultView && <th className="text-left px-6 py-4 font-medium text-gray-500 w-8"></th>}
        <th className="text-left px-6 py-4 font-medium text-gray-500">Orden</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500">Foto</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500">Nombre</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500">Precio</th>
        <th className="text-left px-6 py-4 font-medium text-gray-500">Estado</th>
        <th className="text-right px-6 py-4 font-medium text-gray-500">Acciones</th>
      </tr>
    </thead>
  )

  return (
    <>
      {selectedIds.size > 0 && (
        <BulkTshirtActionsBar
          selectedIds={Array.from(selectedIds)}
          editHref={editSelectedHref}
          onCancel={() => setSelectedIds(new Set())}
          onDeleted={() => setSelectedIds(new Set())}
        />
      )}

      {reorderError && <FormAlert error={reorderError} />}

      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white rounded-2xl border overflow-hidden">
        {isDefaultView ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <table className="w-full text-sm">
                {tableHead}
                <tbody>
                  {items.map((camiseta) => (
                    <SortableRow key={camiseta.id} id={camiseta.id}>
                      {renderRowContent(camiseta)}
                    </SortableRow>
                  ))}
                </tbody>
              </table>
            </SortableContext>
          </DndContext>
        ) : (
          <table className="w-full text-sm">
            {tableHead}
            <tbody>
              {items.map((camiseta) => (
                <tr key={camiseta.id} className="border-b last:border-0 hover:bg-gray-50 transition">
                  {renderRowContent(camiseta)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {items.map((camiseta) => (
          <div key={camiseta.id} className="bg-white rounded-2xl border p-4 flex gap-4">
            <input
              type="checkbox"
              checked={selectedIds.has(camiseta.id)}
              onChange={() => toggleSelected(camiseta.id)}
              aria-label={`Seleccionar ${camiseta.name}`}
              className="mt-1 shrink-0"
            />
            {camiseta.image[0] ? (
              <Image
                src={camiseta.image[0].url}
                alt={camiseta.name}
                width={64}
                height={64}
                className="w-16 h-16 object-cover rounded-lg shrink-0"
              />
            ) : (
              <div className="w-16 h-16 bg-gray-100 rounded-lg shrink-0" />
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">#{ranksById[camiseta.id] ?? '—'}</span>
                <p className="font-medium truncate">{camiseta.name}</p>
              </div>
              <TshirtReferenceBadge reference={camiseta.reference} className="text-xs text-gray-400 mt-0.5" />
              <p className="text-gray-600 text-sm mt-1">
                ${camiseta.price.toLocaleString('es-CO')}
              </p>

              <div className="flex items-center gap-4 mt-3">
                <button
                  type="button"
                  onClick={() => { setMoveError(''); setMoveTarget(camiseta) }}
                  className="flex items-center gap-1 text-sm text-gray-500 hover:text-black transition"
                >
                  <Move size={14} />
                  Mover...
                </button>
                <Link
                  href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
                  className="flex items-center gap-1 text-sm text-gray-500 hover:text-black transition"
                >
                  <Pencil size={14} />
                  Editar
                </Link>
                <DeleteProductButton id={camiseta.id} name={camiseta.name} />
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
    </>
  )
}
