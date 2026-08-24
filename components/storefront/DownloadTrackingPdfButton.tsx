'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { PublicOrderDetail } from '@/types/database'
import { downloadOrderPdf } from '@/lib/pdf/order_pdf'
import { maskFullName, maskPhone, maskDocument, maskWithPrefix } from '@/lib/utils/mask_personal_data'

type DownloadTrackingPdfButtonProps = { order: PublicOrderDetail }

// Botón "Descargar PDF" de /rastrear-pedido — no crea una segunda fuente
// de datos ni una segunda consulta: recibe el MISMO `order`
// (PublicOrderDetail) que ya devolvió trackOrderAction y que
// OrderTrackingResult ya está renderizando en pantalla (la referencia +
// cédula del comprador ya se validaron ahí, ver get_order_tracking — este
// botón nunca vuelve a pedirle nada al servidor, así que no puede
// descargar el PDF de un pedido que el visitante no haya podido consultar
// legítimamente). downloadOrderPdf (lib/pdf/order_pdf.ts) es la ÚNICA
// implementación de PDF de pedido de la app — la comparte con
// DownloadOrderPdfButton (Admin → Pedidos).
//
// Enmascara nombre/documento/teléfono/barrio del destinatario ANTES de
// pasarlos al generador — exactamente los mismos datos y el mismo criterio
// que ya aplica OrderTrackingResult.tsx en pantalla (maskFullName/
// maskPhone/maskDocument/maskWithPrefix): el PDF descargable nunca debe
// revelar más de lo que ya se ve en la página. Sin dirección exacta ni
// complemento (get_order_tracking nunca los expone) — downloadOrderPdf ya
// omite esos campos solo cuando vienen ausentes, sin necesitar ningún caso
// especial acá.
//
// customer_name/customer_email/customer_document/customer_phone se pasan
// explícitamente en `undefined`: PublicOrderDetail SÍ los trae desde
// 20260917000000_public_order_tracking_customer_info.sql (para la Card
// "Cliente" nueva de esta misma página, ver OrderTrackingResult.tsx), pero
// el requisito de esa tarea es "únicamente la representación visual en
// /rastrear-pedido" — el PDF descargable de este flujo debe seguir
// exactamente igual que antes (sin sección "Información del cliente", ver
// downloadOrderPdf), así que se blanquean acá en vez de dejar que el
// `...order` de abajo los arrastre sin enmascarar.
export default function DownloadTrackingPdfButton({ order }: DownloadTrackingPdfButtonProps) {
  const [generating, setGenerating] = useState(false)

  async function handleDownload() {
    if (generating) return
    setGenerating(true)
    try {
      await downloadOrderPdf({
        ...order,
        customer_name: undefined,
        customer_email: undefined,
        customer_document: undefined,
        customer_phone: undefined,
        recipient_name: maskFullName(order.recipient_name),
        recipient_document_number: maskDocument(order.recipient_document_number),
        shipping_phone: maskPhone(order.shipping_phone) ?? order.shipping_phone,
        shipping_neighborhood: maskWithPrefix(order.shipping_neighborhood),
      })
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
      {generating ? 'Generando…' : 'Descargar PDF'}
    </button>
  )
}
