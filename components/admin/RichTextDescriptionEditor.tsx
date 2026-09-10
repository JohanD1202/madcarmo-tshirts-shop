'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bold, Italic, Underline, Plus, Minus } from 'lucide-react'

type RichTextDescriptionEditorProps = {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  rows?: number
}

// Cada click envuelve la selección en un <span style="font-size:factor em">
// nuevo (ver replaceFontMarkersWithSpan) — al usar unidades relativas (em),
// anidar spans sobre una selección ya agrandada/achicada compone el efecto
// sin tener que leer el tamaño actual del DOM.
const FONT_SIZE_UP_FACTOR = 1.15
const FONT_SIZE_DOWN_FACTOR = 0.87

// Formatos que SON un estado activable/desactivable (a diferencia del tamaño
// de letra, que es una acción puntual). El botón correspondiente se resalta
// cuando el cursor/selección está dentro de ese formato.
type FormatState = { bold: boolean; italic: boolean; underline: boolean }
const NO_FORMAT: FormatState = { bold: false, italic: false, underline: false }

// Botón de la barra: `active` (formato vigente en la posición del cursor) se
// pinta como seleccionado (relleno invertido) — el admin ve claramente qué
// formatos están aplicados. `active=false` conserva el estilo discreto de
// siempre.
function toolbarButtonClass(active: boolean): string {
  const base = 'p-2 rounded transition'
  return active
    ? `${base} bg-black text-white dark:bg-white dark:text-black`
    : `${base} text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800`
}

// Reemplaza los <font size="7"> que deja el truco de execCommand('fontSize')
// por <span style="font-size:...">, la única forma de "grande/chico" que
// sanitizeDescriptionHtml (ver lib/utils/rich_description.ts) tiene
// permitido conservar.
function replaceFontMarkersWithSpan(root: HTMLElement, factor: number): void {
  const fonts = root.querySelectorAll('font[size="7"]')
  fonts.forEach((font) => {
    const span = document.createElement('span')
    span.style.fontSize = `${factor}em`
    while (font.firstChild) span.appendChild(font.firstChild)
    font.replaceWith(span)
  })
}

// Editor de texto enriquecido para el campo Descripción — se reutiliza en
// TODOS los formularios que editan descripciones: Camisetas/Gorras/Combos
// (TshirtForm/CapForm/ComboForm) y Carga Masiva / Edición Masiva
// (BulkTshirtCard/BulkEditCard/BulkCapCard/BulkEditCapCard). Barra de
// herramientas con negrita/cursiva/subrayado (con estado visual activo según
// la posición del cursor) + tamaño de letra. El HTML que produce viaja tal
// cual en el estado `description` del formulario y se sanitiza recién al
// guardar (sanitizeDescriptionHtml, llamado desde createTshirt/updateTshirt
// y sus equivalentes de Gorras/Combos — el mismo camino para el CRUD
// individual y para los lotes) — nunca se confía en el HTML del navegador
// para persistir directo. Es compatible con las descripciones antiguas en
// texto plano: el sanitizador conserva el texto y los saltos de línea.
export default function RichTextDescriptionEditor({ value, onChange, placeholder, rows = 5 }: RichTextDescriptionEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  // Evita que el useEffect de sincronización pise lo que el usuario está
  // escribiendo: solo actualiza editorRef.innerHTML cuando `value` cambió
  // por fuera (ej. al cargar datos iniciales), no en cada tecleo propio.
  const lastEmittedValue = useRef(value)
  const [activeFormats, setActiveFormats] = useState<FormatState>(NO_FORMAT)

  // Lee el formato vigente en la posición actual del cursor/selección y
  // actualiza el resaltado de los botones. Si el foco/selección NO está
  // dentro de ESTE editor (puede haber varios montados a la vez en Carga
  // Masiva), no toca nada de ESTE — cada editor solo refleja su propia
  // selección.
  const syncActiveFormats = useCallback(() => {
    const editor = editorRef.current
    if (!editor) return
    const selection = window.getSelection()
    const anchor = selection?.anchorNode
    if (!anchor || !editor.contains(anchor)) {
      setActiveFormats((prev) => (prev === NO_FORMAT ? prev : NO_FORMAT))
      return
    }
    try {
      const next: FormatState = {
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      }
      setActiveFormats((prev) =>
        prev.bold === next.bold && prev.italic === next.italic && prev.underline === next.underline
          ? prev
          : next
      )
    } catch {
      // queryCommandState no soportado en este navegador — los botones se
      // quedan sin resaltar; aplicar/quitar formato sigue funcionando igual.
    }
  }, [])

  useEffect(() => {
    // Enter debe insertar <br> (permitido por el sanitizador) en vez de
    // envolver cada línea en <div>/<p> (que se descartarían) — algunos
    // navegadores ignoran esto, por eso sanitizeDescriptionHtml igual
    // normaliza <div>/<p> como red de seguridad.
    try {
      document.execCommand('defaultParagraphSeparator', false, 'br')
    } catch {
      // Comando no soportado en este navegador — se cae de vuelta al
      // comportamiento por defecto, ya cubierto por la normalización de
      // sanitizeDescriptionHtml.
    }
  }, [])

  // `selectionchange` solo existe a nivel de document: así el resaltado
  // sigue al cursor aunque se mueva con las flechas del teclado, no solo al
  // hacer click o al aplicar un formato desde la barra.
  useEffect(() => {
    document.addEventListener('selectionchange', syncActiveFormats)
    return () => document.removeEventListener('selectionchange', syncActiveFormats)
  }, [syncActiveFormats])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    if (value === lastEmittedValue.current && editor.innerHTML === value) return
    if (document.activeElement === editor) return
    editor.innerHTML = value
    lastEmittedValue.current = value
  }, [value])

  function emitChange() {
    const html = editorRef.current?.innerHTML ?? ''
    lastEmittedValue.current = html
    onChange(html)
  }

  function exec(command: string, arg?: string) {
    editorRef.current?.focus()
    document.execCommand(command, false, arg)
    emitChange()
    // Tras aplicar/quitar un formato, refleja el nuevo estado de inmediato
    // (no esperar al siguiente `selectionchange`).
    syncActiveFormats()
  }

  function applyFontSize(factor: number) {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    document.execCommand('fontSize', false, '7')
    replaceFontMarkersWithSpan(editor, factor)
    emitChange()
  }

  const minHeight = `${rows * 1.5}rem`

  return (
    <div className="border rounded-lg overflow-hidden bg-white dark:bg-gray-900 dark:border-gray-700 focus-within:ring-2 focus-within:ring-black dark:focus-within:ring-gray-400">
      <div className="flex items-center gap-1 border-b dark:border-gray-700 px-2 py-1.5 bg-gray-50 dark:bg-gray-800">
        <button
          type="button"
          onClick={() => exec('bold')}
          className={toolbarButtonClass(activeFormats.bold)}
          title="Negrita"
          aria-label="Negrita"
          aria-pressed={activeFormats.bold}
        >
          <Bold size={16} />
        </button>
        <button
          type="button"
          onClick={() => exec('italic')}
          className={toolbarButtonClass(activeFormats.italic)}
          title="Cursiva"
          aria-label="Cursiva"
          aria-pressed={activeFormats.italic}
        >
          <Italic size={16} />
        </button>
        <button
          type="button"
          onClick={() => exec('underline')}
          className={toolbarButtonClass(activeFormats.underline)}
          title="Subrayado"
          aria-label="Subrayado"
          aria-pressed={activeFormats.underline}
        >
          <Underline size={16} />
        </button>
        <span className="w-px h-5 bg-gray-300 dark:bg-gray-700 mx-1" />
        <button
          type="button"
          onClick={() => applyFontSize(FONT_SIZE_UP_FACTOR)}
          className={toolbarButtonClass(false)}
          title="Aumentar tamaño de letra"
          aria-label="Aumentar tamaño de letra"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          onClick={() => applyFontSize(FONT_SIZE_DOWN_FACTOR)}
          className={toolbarButtonClass(false)}
          title="Disminuir tamaño de letra"
          aria-label="Disminuir tamaño de letra"
        >
          <Minus size={16} />
        </button>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={emitChange}
        onKeyUp={syncActiveFormats}
        onMouseUp={syncActiveFormats}
        onFocus={syncActiveFormats}
        data-placeholder={placeholder}
        style={{ minHeight, whiteSpace: 'pre-wrap' }}
        className="w-full px-4 py-3 outline-none text-sm dark:text-gray-100 [&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-gray-400 dark:[&:empty]:before:text-gray-500"
      />
    </div>
  )
}
