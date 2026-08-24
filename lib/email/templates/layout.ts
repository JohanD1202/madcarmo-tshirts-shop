// Envoltorio HTML compartido por todas las plantillas de correo. Estilos
// inline en cada elemento (no <style> en <head>): la mayoría de clientes de
// correo (Gmail, Outlook) ignoran o recortan hojas de estilo externas/en
// <head>, así que inline es lo único que se renderiza de forma confiable en
// todos. Paleta idéntica a app/globals.css: negro (--primary) para
// encabezado/CTA, gris (--secondary) para texto secundario, blanco de
// fondo — misma identidad visual que el resto de Madcarmo (botones
// rounded-full negros, ver PaymentMethodStep/CheckoutSuccess).
import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import type { AdminOrderItemCombo } from '@/types/database'

const FONT_STACK = "'Helvetica Neue', Helvetica, Arial, sans-serif"

export type EmailLayoutOptions = {
  previewText: string
  title: string
  bodyHtml: string
}

export type RenderedEmail = { subject: string; html: string }

export function renderEmailLayout({ previewText, title, bodyHtml }: EmailLayoutOptions): string {
  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charSet="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0; padding:0; background-color:#f5f5f5; font-family:${FONT_STACK};">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0;">${escapeHtml(previewText)}</div>
    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f5f5f5; padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="max-width:600px; width:100%; background-color:#ffffff; border-radius:12px; overflow:hidden;">
            <tr>
              <td style="background-color:#000000; padding:28px 32px;">
                <span style="color:#ffffff; font-size:22px; font-weight:600; letter-spacing:0.2em; text-transform:uppercase;">Madcarmo</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px; border-top:1px solid #e5e5e5;">
                <p style="margin:0; color:#6b7280; font-size:12px; line-height:1.5;">
                  Este es un correo automático de Madcarmo. Si tienes alguna duda sobre tu pedido, escríbenos a <a href="mailto:madcarmo.col@gmail.com" style="color:#6b7280;">madcarmo.col@gmail.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderButton(href: string, label: string): string {
  return `<table role="presentation" cellPadding="0" cellSpacing="0"><tr><td style="border-radius:999px; background-color:#000000;"><a href="${href}" style="display:inline-block; padding:14px 28px; color:#ffffff; font-size:14px; font-weight:600; letter-spacing:0.02em; text-decoration:none; border-radius:999px;">${escapeHtml(label)}</a></td></tr></table>`
}

// Pie de "Desuscribirme" compartido por todos los correos del Newsletter
// (confirmación hoy; promociones desde Admin en el futuro, ver requisito) —
// deliberadamente un enlace de texto discreto, nunca un botón, para que no
// se confunda con la acción principal del correo (renderButton).
export function renderUnsubscribeFooter(unsubscribeUrl: string): string {
  return `<p style="margin:24px 0 0; font-size:12px; line-height:1.6; color:#9ca3af;">
    ¿Ya no quieres recibir nuestros correos? <a href="${unsubscribeUrl}" style="color:#6b7280; text-decoration:underline;">Desuscribirme</a>
  </p>`
}

// Círculo relleno (span con border-radius:50%, mismo hex que getColorValue)
// + "Color: Nombre", "Talla: X" debajo — misma presentación que
// VariantDisplay.tsx (UI) y order_pdf.ts (PDF), nunca "Color / Talla" en una
// sola línea (ver requisito de unificación de color+talla en pedidos).
// colorHex opcional (mismo criterio que VariantDisplay): cuando viene, pinta
// el círculo con ESE valor en vez de resolverlo por nombre contra
// getColorValue (gorras ya traen su propio cap.color_hex congelado).
function renderVariantLines(color: string | null, size: string | null, colorHex?: string | null): string {
  const colorLine = color
    ? `<br /><span style="display:inline-block; width:10px; height:10px; border-radius:50%; background-color:${colorHex || getColorValue(color)}; border:1px solid #d1d5db; vertical-align:middle; margin-right:4px;"></span><span style="color:#6b7280; font-size:12px; font-weight:600; vertical-align:middle;">Color: ${escapeHtml(formatColorName(color))}</span>`
    : ''
  const sizeLine = size
    ? `<br /><span style="color:#6b7280; font-size:12px; font-weight:600;">Talla: ${escapeHtml(size)}</span>`
    : ''
  return `${colorLine}${sizeLine}`
}

// Desglose "Camisetas: / Gorras:" de un Combo comprado — mismo agrupamiento
// y misma información (cantidad + nombre + referencia + color/talla) que
// ComboComposition.tsx (Admin → Pedidos, /rastrear-pedido, carrito,
// checkout): ningún segundo criterio de qué mostrar por componente, solo
// traducido a HTML con estilos inline en vez de JSX. Las camisetas NUNCA
// muestran su propia "Talla" acá: la talla del Combo (una sola,
// combo_tshirt_items no tiene columna de talla propia — ver
// 20260829000000_combos.sql) ya se muestra UNA vez más arriba, junto al
// item principal del Combo (ver renderItemsTable) — repetirla por cada
// camiseta era el bug que esta función corregía (ver requisito "eliminar
// la línea Talla que aparece dentro de cada camiseta del Combo"). Las
// gorras del Combo siguen mostrando su propia "Talla: U" (talla universal
// fija), en su propia línea (renderVariantLines ya separa color y talla
// con <br/>, nunca en la misma línea).
function renderComboComposition(combo: AdminOrderItemCombo): string {
  if (combo.tshirtItems.length === 0 && combo.capItems.length === 0) return ''

  const tshirtRows = combo.tshirtItems
    .map(
      (item) =>
        `<div style="margin:4px 0 0; font-size:12px; color:#374151;">${item.quantity} ${escapeHtml(item.name)} (Referencia: ${escapeHtml(item.reference)})${renderVariantLines(item.color, null)}</div>`
    )
    .join('')

  const capRows = combo.capItems
    .map(
      (item) =>
        `<div style="margin:4px 0 0; font-size:12px; color:#374151;">${item.quantity} ${escapeHtml(item.name)} (Referencia: ${escapeHtml(item.reference)})${renderVariantLines(item.color, 'U', item.color_hex)}</div>`
    )
    .join('')

  const tshirtBlock = combo.tshirtItems.length > 0
    ? `<div style="margin-top:8px;"><span style="font-size:12px; font-weight:700; color:#000000;">Camisetas:</span>${tshirtRows}</div>`
    : ''
  const capBlock = combo.capItems.length > 0
    ? `<div style="margin-top:8px;"><span style="font-size:12px; font-weight:700; color:#000000;">Gorras:</span>${capRows}</div>`
    : ''

  return `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #e5e5e5;">
    <span style="font-size:12px; font-weight:700; color:#000000;">Incluye:</span>
    ${tshirtBlock}${capBlock}
  </div>`
}

export function renderItemsTable(
  items: Array<{
    product_name: string | null
    product_reference?: string | null
    product_type?: 'tshirt' | 'cap' | 'combo'
    color: string | null
    size: string | null
    quantity: number
    unit_price: number
    combo?: AdminOrderItemCombo | null
  }>,
  formatMoney: (value: number) => string
): string {
  const rows = items
    .map((item) => {
      const lineTotal = item.quantity * item.unit_price
      const referenceLine = item.product_reference
        ? `<br /><span style="color:#6b7280; font-size:12px;">Referencia: ${escapeHtml(item.product_reference)}</span>`
        : ''
      // Los Combos muestran su propia Talla (la del Combo, una sola vez —
      // reutiliza renderVariantLines con color null, ya que un Combo no
      // tiene color propio) seguida de su desglose de componentes
      // (Incluye:, ver renderComboComposition). Para tshirt/cap sigue
      // siendo color/talla del propio item, sin cambios.
      const variantOrComboLines =
        item.product_type === 'combo'
          ? renderVariantLines(null, item.size) + (item.combo ? renderComboComposition(item.combo) : '')
          : renderVariantLines(item.color, item.size)

      return `<tr>
        <td style="padding:10px 0; border-bottom:1px solid #eee; font-size:13px; color:#000000; vertical-align:top;">
          ${escapeHtml(item.product_name ?? 'Producto')}${referenceLine}${variantOrComboLines}
        </td>
        <td style="padding:10px 0; border-bottom:1px solid #eee; font-size:13px; color:#6b7280; text-align:center; vertical-align:top;">x${item.quantity}</td>
        <td style="padding:10px 0; border-bottom:1px solid #eee; font-size:13px; color:#000000; text-align:right; vertical-align:top;">${escapeHtml(formatMoney(lineTotal))}</td>
      </tr>`
    })
    .join('')

  return `<table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin:16px 0;">${rows}</table>`
}

export function renderSummaryRow(label: string, value: string, bold = false): string {
  const weight = bold ? '600' : '400'
  const color = bold ? '#000000' : '#6b7280'
  return `<tr>
    <td style="padding:4px 0; font-size:13px; color:${color}; font-weight:${weight};">${escapeHtml(label)}</td>
    <td style="padding:4px 0; font-size:13px; color:${color}; font-weight:${weight}; text-align:right;">${escapeHtml(value)}</td>
  </tr>`
}
