'use client'

import { useEffect, useRef } from 'react'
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

function toolbarButtonClass(): string {
  return 'p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition text-gray-600 dark:text-gray-300'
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

// Editor de texto enriquecido para el campo Descripción de Camisetas/Gorras/
// Combos (ver TshirtForm/CapForm/ComboForm) — mismo lugar y mismo tamaño
// visual que el <textarea> que reemplaza, con una barra de herramientas
// mínima (negrita/cursiva/subrayado/tamaño de letra) arriba. El HTML que
// produce viaja tal cual en el estado `description` del formulario y se
// sanitiza recién al guardar (ver sanitizeDescriptionHtml, llamado desde
// createTshirt/updateTshirt y sus equivalentes de Gorras/Combos) — nunca se
// confía en el HTML del navegador para persistir directo.
export default function RichTextDescriptionEditor({ value, onChange, placeholder, rows = 5 }: RichTextDescriptionEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  // Evita que el useEffect de sincronización pise lo que el usuario está
  // escribiendo: solo actualiza editorRef.innerHTML cuando `value` cambió
  // por fuera (ej. al cargar datos iniciales), no en cada tecleo propio.
  const lastEmittedValue = useRef(value)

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
        <button type="button" onClick={() => exec('bold')} className={toolbarButtonClass()} title="Negrita" aria-label="Negrita">
          <Bold size={16} />
        </button>
        <button type="button" onClick={() => exec('italic')} className={toolbarButtonClass()} title="Cursiva" aria-label="Cursiva">
          <Italic size={16} />
        </button>
        <button type="button" onClick={() => exec('underline')} className={toolbarButtonClass()} title="Subrayado" aria-label="Subrayado">
          <Underline size={16} />
        </button>
        <span className="w-px h-5 bg-gray-300 dark:bg-gray-700 mx-1" />
        <button
          type="button"
          onClick={() => applyFontSize(FONT_SIZE_UP_FACTOR)}
          className={toolbarButtonClass()}
          title="Aumentar tamaño de letra"
          aria-label="Aumentar tamaño de letra"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          onClick={() => applyFontSize(FONT_SIZE_DOWN_FACTOR)}
          className={toolbarButtonClass()}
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
        data-placeholder={placeholder}
        style={{ minHeight, whiteSpace: 'pre-wrap' }}
        className="w-full px-4 py-3 outline-none text-sm dark:text-gray-100 [&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-gray-400 dark:[&:empty]:before:text-gray-500"
      />
    </div>
  )
}
