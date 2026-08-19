import sanitizeHtml from 'sanitize-html'

// Formato enriquecido soportado por la Descripción de Camisetas/Gorras/
// Combos (ver RichTextDescriptionEditor.tsx): negrita, cursiva, subrayado,
// tamaño de letra (vía <span style="font-size">) y saltos de línea (<br>).
// Cualquier otra etiqueta/atributo se descarta — este es el único punto de
// la app que decide qué HTML puede llegar a persistirse en `description`.
const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['b', 'strong', 'i', 'em', 'u', 'br', 'span'],
  allowedAttributes: { span: ['style'] },
  allowedStyles: {
    span: { 'font-size': [/^[\d.]+(px|em|rem|%)$/] },
  },
  disallowedTagsMode: 'discard',
}

// contentEditable (ver RichTextDescriptionEditor.tsx) puede envolver cada
// línea en <div>/<p> al presionar Enter en navegadores que ignoran
// `defaultParagraphSeparator` — como esas etiquetas no están permitidas,
// sanitize-html las descartaría dejando el texto de cada línea pegado sin
// separación. Se inserta un <br> justo antes de cada apertura de <div>/<p>
// para que el salto de línea sobreviva aunque el contenedor se descarte.
function normalizeBlockBreaks(html: string): string {
  return html.replace(/<(div|p)(\s[^>]*)?>/gi, '<br><$1$2>')
}

// Única función que debe usarse para sanitizar `description` antes de
// guardarla (ver createTshirt/updateTshirt y sus equivalentes de Gorras y
// Combos) — cubre tanto el HTML que produce RichTextDescriptionEditor como
// el texto plano con saltos de línea (\n) que todavía envían Carga Masiva y
// Edición Masiva: sanitize-html conserva los \n tal cual (ver
// components/tshirts/ProductGallery no aplica; el render usa
// `whitespace-pre-wrap`, ver app/producto/[slug]/page.tsx) y escapa
// cualquier `<`/`&` suelto en vez de interpretarlo como markup.
export function sanitizeDescriptionHtml(raw: string): string {
  if (!raw) return ''
  const withBlockBreaks = normalizeBlockBreaks(raw)
  let out = sanitizeHtml(withBlockBreaks, SANITIZE_OPTIONS).trim()
  out = out.replace(/^(<br\s*\/?>\s*)+/i, '')
  out = out.replace(/(<br\s*\/?>\s*){2,}$/i, '<br />')
  return out
}

// Convierte texto plano (sin ningún markup) al mismo formato HTML que
// persiste `description` — usado por ComboForm.tsx para que la Descripción
// autogenerada a partir de los productos incluidos (ver
// lib/utils/combo_description.ts, que sigue devolviendo texto plano) viaje
// por el mismo canal HTML que edita RichTextDescriptionEditor, en vez de
// mezclar dos formatos distintos en el mismo estado.
export function escapePlainTextToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n|\r|\n/g, '<br>')
}

// Fallback de `description` para <meta name="description"> cuando el
// producto no tiene meta_description propia (ver generateMetadata en
// app/producto|gorras|combos/[slug]/page.tsx) — a diferencia del render
// público, un <meta> no debe contener markup, así que acá se descarta todo
// tag conservando solo el texto, con <br> convertido a espacio para no unir
// palabras de líneas distintas.
export function descriptionHtmlToPlainText(html: string): string {
  if (!html) return ''
  const withSpaces = html.replace(/<br\s*\/?>/gi, ' ')
  const stripped = sanitizeHtml(withSpaces, { allowedTags: [], allowedAttributes: {} })
  return stripped.replace(/\s+/g, ' ').trim()
}
