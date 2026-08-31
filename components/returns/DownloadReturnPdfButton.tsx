'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { ReturnDetail } from '@/types/database'
import { downloadReturnPdf, type ReturnPdfContext } from '@/lib/pdf/return_pdf'

type Props = {
  ret: ReturnDetail
  // 'customer' (Mi Cuenta) omite las notas internas del equipo; 'admin'
  // (Panel Admin) incluye inspección/reembolso/observaciones completas.
  context?: ReturnPdfContext
}

// Botón "Descargar en PDF" del detalle de una devolución — no crea una
// segunda fuente de datos: recibe el MISMO ReturnDetail que ya resolvió la
// página (getReturnDetailForProfile / getAdminReturnDetail). downloadReturnPdf
// reutiliza la infraestructura jsPDF compartida con el PDF de pedido/PQRSF.
// Mismo look que DownloadOrderPdfButton / DownloadPqrsfPdfButton.
export default function DownloadReturnPdfButton({ ret, context = 'customer' }: Props) {
  const [generating, setGenerating] = useState(false)

  async function handleDownload() {
    if (generating) return
    setGenerating(true)
    try {
      await downloadReturnPdf(ret, context)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={generating}
      className="flex shrink-0 items-center gap-2 rounded-lg border px-4 py-2 text-sm transition hover:border-black disabled:opacity-50 dark:border-gray-700 dark:hover:border-gray-300"
    >
      {generating ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {generating ? 'Generando…' : 'Descargar en PDF'}
    </button>
  )
}
