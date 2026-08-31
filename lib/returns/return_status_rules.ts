import { RETURN_STATUS_TRANSITIONS } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'

// Módulo puro (sin Supabase, sin 'use server'/'use client'): lo importan
// tanto ReturnStatusManager.tsx ('use client', para no ofrecer una opción
// inalcanzable en el select) como updateReturnStatus en return_service.ts
// (servidor, la validación real, además del trigger DB). Una sola
// implementación del flujo de estados. Espejo de
// lib/pqrsf/pqrsf_status_rules.ts.

// Solo hacia adelante. Mantener el estado igual (from === to) NO es una
// transición y no pasa por acá.
export function isValidReturnStatusTransition(from: ReturnStatus, to: ReturnStatus): boolean {
  return RETURN_STATUS_TRANSITIONS[from]?.includes(to) ?? false
}

export type ReturnStatusChangeFields = {
  trackingNumber?: string | null
  carrierInfo?: string | null
  refundAmount?: number | null
  refundMethod?: string | null
}

// Campos obligatorios según el estado DESTINO. Devuelve el primer mensaje de
// error, o null si está completo. Mismo criterio que
// validateOrderStatusChangeFields.
export function validateReturnStatusChangeFields(
  to: ReturnStatus,
  fields: ReturnStatusChangeFields
): string | null {
  if (to === 'en_transito') {
    if (!fields.trackingNumber?.trim()) {
      return 'El número de guía es obligatorio para marcar la devolución como "En tránsito"'
    }
    if (!fields.carrierInfo?.trim()) {
      return 'La información de la transportadora es obligatoria para marcar la devolución como "En tránsito"'
    }
  }

  if (to === 'reembolsada') {
    if (fields.refundAmount == null || Number.isNaN(fields.refundAmount) || fields.refundAmount < 0) {
      return 'El valor reembolsado es obligatorio para marcar la devolución como "Reembolsada"'
    }
    if (!fields.refundMethod?.trim()) {
      return 'El medio de reembolso es obligatorio para marcar la devolución como "Reembolsada"'
    }
  }

  return null
}
