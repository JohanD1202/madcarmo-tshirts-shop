'use client'

import { Copy } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'

type CopyReferenceButtonProps = {
  reference: string
  // 'icon': solo el ícono, ahorra espacio (tabla de Admin -> Pedidos,
  // confirmación de pedido del cliente). 'label': ícono + texto, para
  // contextos con más espacio disponible (tarjeta móvil de Admin ->
  // Pedidos). Mismo componente en todos los casos, sin duplicar la lógica
  // de copiado.
  variant?: 'icon' | 'label'
  // Nombre de lo que se copia — se usa en el título, el aria-label, el texto
  // del botón (variant 'label') y el toast. Por defecto 'Referencia' (uso
  // histórico en Admin -> Pedidos). El Centro de PQRSF pasa 'Radicado'.
  entityLabel?: string
}

// navigator.clipboard requiere un contexto seguro (https/localhost) y no
// existe en navegadores viejos — fallback a document.execCommand('copy') vía
// un textarea oculto, igual que cualquier polyfill clásico de "copiar al
// portapapeles".
async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // sigue al fallback de abajo
    }
  }

  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()
    const succeeded = document.execCommand('copy')
    document.body.removeChild(textarea)
    return succeeded
  } catch {
    return false
  }
}

export default function CopyReferenceButton({
  reference,
  variant = 'icon',
  entityLabel = 'Referencia',
}: CopyReferenceButtonProps) {
  const { showToast } = useToast()
  const lower = entityLabel.toLowerCase()

  async function handleClick(e: React.MouseEvent) {
    // Defensivo: si en algún punto este botón termina anidado dentro de un
    // <Link> (ej. una tarjeta clicable), evita que el click también navegue.
    e.preventDefault()
    e.stopPropagation()

    const copied = await copyToClipboard(reference)
    if (copied) showToast(`${entityLabel} ${reference} ${entityLabel.endsWith('a') ? 'copiada' : 'copiado'}`)
    else showToast(`No se pudo copiar ${lower === 'radicado' ? 'el' : 'la'} ${lower}`, 'error')
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      title={`Copiar ${lower}`}
      aria-label={`Copiar ${lower} ${reference}`}
      className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
    >
      <Copy size={14} />
      {variant === 'label' && `Copiar ${lower}`}
    </button>
  )
}
