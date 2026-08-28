'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'

type AdminCustomersToolbarProps = {
  // Total de clientes del filtro/búsqueda actuales (para no intentar
  // descargar un PDF vacío).
  total: number
  // Query string ya serializada de la vista actual (q + f), sin el '?'.
  exportQuery: string
}

// Único botón de la esquina superior derecha de Admin -> Clientes:
// [Descargar en PDF]. El PDF se pide a la ruta server-side
// /admin/clientes/pdf (genera TODO el resultado, no solo la página).
//
// El botón "Acciones" se retiró: su único contenido ("Enviar Correos") era
// un placeholder sin efecto (queueCustomerEmailAction respondía
// { queued: false } sin enviar nada). El envío real de correos lo maneja
// MailerLite por su cuenta; las acciones útiles sobre un cliente concreto
// (copiar correo/teléfono, escribir un correo) viven ahora en el perfil del
// cliente (/admin/clientes/[id]).
export default function AdminCustomersToolbar({ total, exportQuery }: AdminCustomersToolbarProps) {
  const [downloading, setDownloading] = useState(false)
  const [message, setMessage] = useState('')

  async function handleDownload() {
    setMessage('')
    if (total === 0) {
      setMessage('No hay clientes para exportar con los filtros actuales.')
      return
    }
    setDownloading(true)
    try {
      const res = await fetch(`/admin/clientes/pdf${exportQuery ? `?${exportQuery}` : ''}`)
      if (!res.ok) {
        setMessage(res.status === 409 ? await res.text() : 'No se pudo generar el PDF.')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `clientes-${new Date().toISOString().slice(0, 10)}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setMessage('No se pudo generar el PDF.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
      >
        <Download size={16} />
        {downloading ? 'Generando...' : 'Descargar en PDF'}
      </button>
      {message && <p className="text-xs text-amber-700 dark:text-amber-300">{message}</p>}
    </div>
  )
}
