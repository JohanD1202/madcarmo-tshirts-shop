'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Pencil, GripVertical, Move } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Tshirt } from '@/types/database'
import { reorderTshirtsSubsetAction, moveTshirtToPositionAction } from '@/lib/actions/admin_tshirts_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import DeleteProductButton from './DeleteProductButton'
import MoveTshirtDialog from './MoveTshirtDialog'
import BulkTshirtActionsBar from './BulkTshirtActionsBar'
import FormAlert from './FormAlert'
import SortableRow from './SortableRow'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import TshirtVisibilityToggle from './TshirtVisibilityToggle'
import ImageLightbox from '@/components/ui/ImageLightbox'

type TshirtListProps = {
  tshirts: Tshirt[]
  ranksById: Record<string, number>
  totalCount: number
  fromParam: string
}

export default function TshirtList({ tshirts, ranksById, totalCount, fromParam }: TshirtListProps) {
  const router = useRouter()
  const [moveTarget, setMoveTarget] = useState<Tshirt | null>(null)
  const [moveError, setMoveError] = useState('')
  const [isMoving, startMoveTransition] = useTransition()
  // Imagen ampliada al hacer click en la foto del producto (tabla de
  // escritorio y card de móvil) — reutiliza el visor centralizado
  // ImageLightbox, el mismo del formulario de camisetas y el Hero de campaña.
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)

  // El drag & drop siempre está activo, con o sin filtros/búsqueda: se
  // arrastra el listado visible (esta página, filtrada o no) y el nuevo
  // orden se funde con el catálogo completo por identidad, no por posición
  // (ver reorderTshirtsSubset en lib/services/tshirts_service.ts) — ya no
  // depende de que lo visible sea un tramo contiguo del orden completo.
  const { items, handleDragEnd, error: reorderError } = useDragReorder(tshirts, reorderTshirtsSubsetAction)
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
  // Se compara por el conjunto de ids visibles (no por identidad de
  // `tshirts`): una nueva página/filtro/búsqueda SÍ cambia qué ids están en
  // pantalla y debe limpiar la selección, pero un refresh que solo actualiza
  // campos (ej. is_visible tras la acción masiva "Volverlas Invisibles/
  // Visibles", ver BulkTshirtActionsBar) no cambia esos ids y no debe
  // arrastrar la selección — ver requisito "mantener selección coherente".
  const idsKey = tshirts.map((camiseta) => camiseta.id).join(',')
  const [prevIdsKey, setPrevIdsKey] = useState(idsKey)
  if (idsKey !== prevIdsKey) {
    setPrevIdsKey(idsKey)
    setSelectedIds(new Set())
  }

  const allSelected = items.length > 0 && items.every((camiseta) => selectedIds.has(camiseta.id))
  const selectedTshirts = items
    .filter((camiseta) => selectedIds.has(camiseta.id))
    .map((camiseta) => ({ id: camiseta.id, is_visible: camiseta.is_visible }))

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
        <td className="px-6 py-4 text-gray-300 dark:text-gray-600">
          <GripVertical size={16} />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{ranksById[camiseta.id] ?? '—'}</td>
        <td className="px-6 py-4">
          {camiseta.image[0] ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoomSrc(camiseta.image[0].url) }}
              aria-label={`Ampliar imagen de ${camiseta.name}`}
              className="block cursor-zoom-in"
            >
              <Image
                src={camiseta.image[0].url}
                alt={camiseta.name}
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
          <p className="font-medium">{camiseta.name}</p>
          <TshirtReferenceBadge reference={camiseta.reference} className="mt-0.5" />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400 font-bold">
          ${camiseta.price.toLocaleString('es-CO')}
        </td>
        <td className="px-6 py-4">
          <TshirtVisibilityToggle tshirtId={camiseta.id} isVisible={camiseta.is_visible} />
        </td>
        <td className="px-6 py-4">
          <div className="flex items-center justify-end gap-4">
            <button
              type="button"
              onClick={() => { setMoveError(''); setMoveTarget(camiseta) }}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              <Move size={14} />
              Mover...
            </button>
            <Link
              href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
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
    <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
      <tr>
        <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400 w-8">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleSelectAll}
            aria-label="Seleccionar todas las camisetas visibles"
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
        <BulkTshirtActionsBar
          selectedTshirts={selectedTshirts}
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
                {items.map((camiseta) => (
                  <SortableRow key={camiseta.id} id={camiseta.id}>
                    {renderRowContent(camiseta)}
                  </SortableRow>
                ))}
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {items.map((camiseta) => (
          <div key={camiseta.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex gap-4">
            <input
              type="checkbox"
              checked={selectedIds.has(camiseta.id)}
              onChange={() => toggleSelected(camiseta.id)}
              aria-label={`Seleccionar ${camiseta.name}`}
              className="mt-1 shrink-0"
            />
            {camiseta.image[0] ? (
              <button
                type="button"
                onClick={() => setZoomSrc(camiseta.image[0].url)}
                aria-label={`Ampliar imagen de ${camiseta.name}`}
                className="shrink-0 cursor-zoom-in"
              >
                <Image
                  src={camiseta.image[0].url}
                  alt={camiseta.name}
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
                <span className="text-xs text-gray-400 dark:text-gray-500">#{ranksById[camiseta.id] ?? '—'}</span>
                <p className="font-medium truncate">{camiseta.name}</p>
              </div>
              <TshirtReferenceBadge reference={camiseta.reference} className="mt-0.5" />
              <div className="flex items-center gap-2 mt-1">
                <p className="text-gray-600 dark:text-gray-400 text-sm font-bold">
                  ${camiseta.price.toLocaleString('es-CO')}
                </p>
                <TshirtVisibilityToggle tshirtId={camiseta.id} isVisible={camiseta.is_visible} />
              </div>

              <div className="flex items-center gap-4 mt-3">
                <button
                  type="button"
                  onClick={() => { setMoveError(''); setMoveTarget(camiseta) }}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                >
                  <Move size={14} />
                  Mover...
                </button>
                <Link
                  href={`/admin/camisetas/${camiseta.id}?from=${fromParam}`}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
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

      <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
    </>
  )
}
