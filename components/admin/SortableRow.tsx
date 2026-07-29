'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

type SortableRowProps = {
  id: string
  children: React.ReactNode
}

// Fila de tabla arrastrable en su totalidad (no solo un ícono/handle) —
// requisito explícito del drag & drop de /admin/categorias y
// /admin/etiquetas. `listeners`/`attributes` van en el <tr> completo;
// dnd-kit solo interpreta el gesto como drag después de superar el umbral
// de distancia del sensor (ver PointerSensor en CategoryList/TagList), así
// que los clicks normales en los links/botones de la fila (Editar,
// Eliminar) siguen funcionando.
export default function SortableRow({ id, children }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    cursor: 'grab',
  }

  return (
    <tr
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="border-b last:border-0 hover:bg-gray-50 transition"
    >
      {children}
    </tr>
  )
}
