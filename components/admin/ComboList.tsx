'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Pencil, GripVertical, Move } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Combo } from '@/types/database'
import { reorderCombosSubsetAction, moveComboToPositionAction, deleteComboAction } from '@/lib/actions/admin_combos_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import DeleteProductButton from './DeleteProductButton'
import MoveTshirtDialog from './MoveTshirtDialog'
import FormAlert from './FormAlert'
import SortableRow from './SortableRow'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import ComboVisibilityToggle from './ComboVisibilityToggle'
import ImageLightbox from '@/components/ui/ImageLightbox'

type ComboListProps = {
  combos: Combo[]
  ranksById: Record<string, number>
  totalCount: number
  fromParam: string
}

// Mismo componente que CapList (ver ese componente para el razonamiento
// completo de cada patrón: drag & drop cross-página, "Mover..." por
// posición), reducido a las columnas mínimas pedidas para Combos (imagen
// principal, nombre, precio, referencia, estado, acciones) y sin selección
// múltiple/acciones en lote (no pedido para Combos, a diferencia de
// Camisetas/Gorras). MoveTshirtDialog/TshirtReferenceBadge se reutilizan
// tal cual: ninguno de los dos depende de nada específico de un tipo de
// producto.
export default function ComboList({ combos, ranksById, totalCount, fromParam }: ComboListProps) {
  const router = useRouter()
  const [moveTarget, setMoveTarget] = useState<Combo | null>(null)
  const [moveError, setMoveError] = useState('')
  const [isMoving, startMoveTransition] = useTransition()
  // Imagen ampliada al hacer click en la foto (tabla de escritorio y card
  // de móvil) — reutiliza el visor centralizado ImageLightbox.
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)

  const { items, handleDragEnd, error: reorderError } = useDragReorder(combos, reorderCombosSubsetAction)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  function handleMoveConfirm(position: number) {
    if (!moveTarget) return
    setMoveError('')
    startMoveTransition(async () => {
      const result = await moveComboToPositionAction(moveTarget.id, position)
      if (result.error) {
        setMoveError(result.error)
        return
      }
      setMoveTarget(null)
      router.refresh()
    })
  }

  function renderRowContent(combo: Combo) {
    return (
      <>
        <td className="px-6 py-4 text-gray-300 dark:text-gray-600">
          <GripVertical size={16} />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{ranksById[combo.id] ?? '—'}</td>
        <td className="px-6 py-4">
          {combo.combo_images[0] ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoomSrc(combo.combo_images[0].url) }}
              aria-label={`Ampliar imagen de ${combo.name}`}
              className="block cursor-zoom-in"
            >
              <Image
                src={combo.combo_images[0].url}
                alt={combo.name}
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
          <p className="font-medium">{combo.name}</p>
          <TshirtReferenceBadge reference={combo.reference} className="mt-0.5" />
        </td>
        <td className="px-6 py-4 text-gray-600 dark:text-gray-400 font-bold">
          ${combo.price.toLocaleString('es-CO')}
        </td>
        <td className="px-6 py-4">
          <ComboVisibilityToggle comboId={combo.id} isVisible={combo.is_visible} />
        </td>
        <td className="px-6 py-4">
          <div className="flex items-center justify-end gap-4">
            <button
              type="button"
              onClick={() => { setMoveError(''); setMoveTarget(combo) }}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              <Move size={14} />
              Mover...
            </button>
            <Link
              href={`/admin/combos/${combo.id}?from=${fromParam}`}
              className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              <Pencil size={14} />
              Editar
            </Link>
            <DeleteProductButton id={combo.id} name={combo.name} entityLabel="combo" deleteAction={deleteComboAction} />
          </div>
        </td>
      </>
    )
  }

  const tableHead = (
    <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
      <tr>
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
      {reorderError && <FormAlert error={reorderError} />}

      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <table className="w-full text-sm">
              {tableHead}
              <tbody>
                {items.map((combo) => (
                  <SortableRow key={combo.id} id={combo.id}>
                    {renderRowContent(combo)}
                  </SortableRow>
                ))}
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {items.map((combo) => (
          <div key={combo.id} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex gap-4">
            {combo.combo_images[0] ? (
              <button
                type="button"
                onClick={() => setZoomSrc(combo.combo_images[0].url)}
                aria-label={`Ampliar imagen de ${combo.name}`}
                className="shrink-0 cursor-zoom-in"
              >
                <Image
                  src={combo.combo_images[0].url}
                  alt={combo.name}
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
                <span className="text-xs text-gray-400 dark:text-gray-500">#{ranksById[combo.id] ?? '—'}</span>
                <p className="font-medium truncate">{combo.name}</p>
              </div>
              <TshirtReferenceBadge reference={combo.reference} className="mt-0.5" />
              <div className="flex items-center gap-2 mt-1">
                <p className="text-gray-600 dark:text-gray-400 text-sm font-bold">
                  ${combo.price.toLocaleString('es-CO')}
                </p>
                <ComboVisibilityToggle comboId={combo.id} isVisible={combo.is_visible} />
              </div>

              <div className="flex items-center gap-4 mt-3">
                <button
                  type="button"
                  onClick={() => { setMoveError(''); setMoveTarget(combo) }}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                >
                  <Move size={14} />
                  Mover...
                </button>
                <Link
                  href={`/admin/combos/${combo.id}?from=${fromParam}`}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                >
                  <Pencil size={14} />
                  Editar
                </Link>
                <DeleteProductButton id={combo.id} name={combo.name} entityLabel="combo" deleteAction={deleteComboAction} />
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
