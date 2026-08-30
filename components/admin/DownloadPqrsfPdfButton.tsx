'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { PqrsfDetail } from '@/types/database'
import { downloadPqrsfPdf } from '@/lib/pdf/pqrsf_pdf'

// Botón "Descargar en PDF" del detalle de una PQRSF en el Panel Admin. No
// crea una segunda fuente de datos: recibe el MISMO `pqrsf` (PqrsfDetail) que
// ya resolvió getAdminPqrsfDetail para renderizar la página. downloadPqrsfPdf
// (lib/pdf/pqrsf_pdf.ts) es la ÚNICA implementación de PDF de PQRSF — la
// comparte con la consulta pública (DownloadPqrsfPdfButton de /contacto). El
// PDF solo incluye los campos del caso y su plazo/estado, nunca datos
// administrativos internos.
export default function DownloadPqrsfPdfButton({ pqrsf }: { pqrsf: PqrsfDetail }) {
  const [generating, setGenerating] = useState(false)

  async function handleDownload() {
    if (generating) return
    setGenerating(true)
    try {
      await downloadPqrsfPdf(pqrsf)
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
