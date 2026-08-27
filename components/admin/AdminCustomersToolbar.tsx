'use client'

import { useState } from 'react'
import { Download, MoreHorizontal } from 'lucide-react'
import AdminCustomersActionsModal from './AdminCustomersActionsModal'

type AdminCustomersToolbarProps = {
  // Total de clientes del filtro/búsqueda actuales (para no intentar
  // descargar un PDF vacío).
  total: number
  // Query string ya serializada de la vista actual (q + f), sin el '?'.
  exportQuery: string
}

// Botones de la esquina superior derecha de Admin -> Clientes:
// [Descargar en PDF] [Acciones]. El PDF se pide a la ruta server-side
// /admin/clientes/pdf (genera TODO el resultado, no solo la página).
export default function AdminCustomersToolbar({ total, exportQuery }: AdminCustomersToolbarProps) {
  const [actionsOpen, setActionsOpen] = useState(false)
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
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
        >
          <Download size={16} />
          {downloading ? 'Generando...' : 'Descargar en PDF'}
        </button>
        <button
          type="button"
          onClick={() => setActionsOpen(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm bg-black text-white hover:bg-gray-800 transition"
        >
          <MoreHorizontal size={16} />
          Acciones
        </button>
      </div>
      {message && <p className="text-xs text-amber-700 dark:text-amber-300">{message}</p>}

      <AdminCustomersActionsModal open={actionsOpen} onClose={() => setActionsOpen(false)} />
    </div>
  )
}
