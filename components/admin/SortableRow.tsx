'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

type SortableRowProps = {
  id: string
  children: React.ReactNode
}

// Ícono de 6 puntos (mismo lenguaje visual que GripVertical, ya usado junto
// a estas filas) codificado como cursor de imagen, siempre negro.
//
// Por qué no basta con `cursor: grab`/`cursor: grabbing`: esos son cursores
// "del sistema" — el navegador delega su dibujo al tema de punteros activo
// del sistema operativo, igual que con las flechas normales. En Windows, con
// ciertos esquemas de puntero (temas claros/blancos, alto contraste, algunos
// paquetes de cursores personalizados), el ícono de mano que representa
// grab/grabbing se renderiza en blanco o casi blanco, y queda invisible
// sobre las filas (fondo claro). No hay ninguna propiedad CSS que permita
// recolorear un cursor del sistema — la única forma de garantizar un color
// exacto es reemplazarlo por una imagen de cursor propia, que el navegador
// sí dibuja tal cual se define (sin pasar por el tema del SO). `grab`/
// `grabbing` quedan como último recurso textual, por si el navegador no
// soporta cursores de imagen.
const DRAG_CURSOR_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cg fill='black'%3E%3Ccircle cx='9' cy='6' r='1.6'/%3E%3Ccircle cx='9' cy='12' r='1.6'/%3E%3Ccircle cx='9' cy='18' r='1.6'/%3E%3Ccircle cx='15' cy='6' r='1.6'/%3E%3Ccircle cx='15' cy='12' r='1.6'/%3E%3Ccircle cx='15' cy='18' r='1.6'/%3E%3C/g%3E%3C/svg%3E"
const GRAB_CURSOR = `url("${DRAG_CURSOR_ICON}") 12 12, grab`
const GRABBING_CURSOR = `url("${DRAG_CURSOR_ICON}") 12 12, grabbing`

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
    cursor: isDragging ? GRABBING_CURSOR : GRAB_CURSOR,
  }

  return (
    <tr
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition"
    >
      {children}
    </tr>
  )
}
