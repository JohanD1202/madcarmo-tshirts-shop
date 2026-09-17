'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'

type AdminStockToolbarProps = {
  // Total de filas de stock del filtro actual (para no intentar descargar
  // un PDF vacío) — mismo criterio que AdminCustomersToolbar.
  total: number
  // Query string ya serializada de la vista actual (mismos filtros que
  // /admin/stock), sin el '?'.
  exportQuery: string
}

// Botón [Descargar en PDF] de Admin -> Stock — mismo patrón exacto que
// AdminCustomersToolbar.tsx: pide el PDF a la ruta server-side
// /admin/stock/pdf (genera TODO el stock del filtro actual, no solo la
// página visible) y lo descarga vía blob.
export default function AdminStockToolbar({ total, exportQuery }: AdminStockToolbarProps) {
  const [downloading, setDownloading] = useState(false)
  const [message, setMessage] = useState('')

  async function handleDownload() {
    setMessage('')
    if (total === 0) {
      setMessage('No hay stock para exportar con los filtros actuales.')
      return
    }
    setDownloading(true)
    try {
      const res = await fetch(`/admin/stock/pdf${exportQuery ? `?${exportQuery}` : ''}`)
      if (!res.ok) {
        setMessage(res.status === 409 ? await res.text() : 'No se pudo generar el PDF.')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `stock-${new Date().toISOString().slice(0, 10)}.pdf`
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
