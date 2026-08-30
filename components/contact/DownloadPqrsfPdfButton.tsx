'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { PublicPqrsfLookup } from '@/types/database'
import { downloadPqrsfPdf } from '@/lib/pdf/pqrsf_pdf'

// Botón "Descargar PDF" de la consulta pública (FASE 13). No crea una segunda
// fuente de datos ni una segunda consulta: recibe el MISMO objeto
// (PublicPqrsfLookup) que ya devolvió lookupPqrsfAction — validado en el
// servidor con la pareja identificación + radicado — y que PqrsfLookupResult
// ya muestra en pantalla. Nunca vuelve a pedirle nada al servidor, así que no
// puede generar el PDF de una PQRSF que el visitante no haya podido consultar
// legítimamente. downloadPqrsfPdf (lib/pdf/pqrsf_pdf.ts) reutiliza la misma
// infraestructura jsPDF que el PDF de pedido.
export default function DownloadPqrsfPdfButton({ pqrsf }: { pqrsf: PublicPqrsfLookup }) {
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
      className="flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm transition hover:border-black disabled:opacity-50 dark:border-gray-700 dark:hover:border-gray-300"
    >
      {generating ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {generating ? 'Generando…' : 'Descargar PDF'}
    </button>
  )
}
