'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { AdminOrderDetail } from '@/types/database'
import { downloadOrderPdf } from '@/lib/pdf/order_pdf'

type DownloadOrderPdfButtonProps = { order: AdminOrderDetail }

// Botón "Descargar en PDF" de /admin/pedidos/[id] — no crea una segunda
// fuente de datos: recibe el MISMO `order` (AdminOrderDetail) que ya
// resolvió getAdminOrder para renderizar la página. downloadOrderPdf (ver
// lib/pdf/order_pdf.ts) es la ÚNICA implementación de PDF de pedido de la
// app — la comparte con DownloadTrackingPdfButton (/rastrear-pedido).
export default function DownloadOrderPdfButton({ order }: DownloadOrderPdfButtonProps) {
  const [generating, setGenerating] = useState(false)

  async function handleDownload() {
    if (generating) return
    setGenerating(true)
    try {
      await downloadOrderPdf(order)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={generating}
      className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:border-black dark:hover:border-gray-300 transition disabled:opacity-50 shrink-0"
    >
      {generating ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {generating ? 'Generando…' : 'Descargar en PDF'}
    </button>
  )
}
