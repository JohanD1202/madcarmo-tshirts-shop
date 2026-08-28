// Copia al portapapeles con fallback a document.execCommand para
// navegadores sin navigator.clipboard o fuera de un contexto seguro
// (mismo enfoque que components/ui/CopyReferenceButton.tsx). Extraído a un
// util para poder reutilizarlo en las acciones rápidas del perfil de
// cliente sin duplicar la lógica.
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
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
