import { RETURN_STATUS_TRANSITIONS } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'

// Módulo puro (sin Supabase, sin 'use server'/'use client'): lo importan
// tanto ReturnStatusManager.tsx ('use client', para no ofrecer una opción
// inalcanzable en el select y validar el diálogo de confirmación antes de
// enviar) como updateReturnStatus en return_service.ts (servidor, la
// validación real, además del trigger DB). Una sola implementación del
// flujo de estados. Espejo de lib/pqrsf/pqrsf_status_rules.ts.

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
  // Nota que el admin escribe al avanzar el estado: va al historial y, si el
  // estado destino genera correo, también al cliente (ver requisito 16).
  // Obligatoria para 'aceptada_y_reembolsada', 'rechazada' y 'no_aceptada'
  // (histórico).
  note?: string | null
}

// Campos obligatorios según el estado DESTINO. Devuelve el primer mensaje de
// error, o null si está completo. Centralizado acá para que frontend
// (diálogo de confirmación) y backend (updateReturnStatus + Server Action)
// validen EXACTAMENTE lo mismo — mismo criterio que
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
      return 'La transportadora es obligatoria para marcar la devolución como "En tránsito"'
    }
  }

  // Rechazo (desde "En revisión" o tras la inspección física): el motivo es
  // obligatorio — queda en el historial de la devolución y se envía al
  // cliente en el correo de rechazo.
  if (to === 'rechazada') {
    if (!fields.note?.trim()) {
      return 'Debes registrar el motivo del rechazo para marcar la devolución como "Rechazada"'
    }
  }

  // Histórico: 'no_aceptada' ya no es un destino del flujo activo (se unificó
  // en 'rechazada'), pero se conserva la validación por si se renderiza/gestiona
  // una devolución antigua que lo tenga.
  if (to === 'no_aceptada') {
    if (!fields.note?.trim()) {
      return 'Debes registrar el motivo para marcar la devolución como "No aceptada"'
    }
  }

  // "Aceptada y reembolsada" reúne aceptación + reembolso en un solo paso:
  // valor y medio de reembolso + nota de resultado, todos obligatorios.
  if (to === 'aceptada_y_reembolsada') {
    if (fields.refundAmount == null || Number.isNaN(fields.refundAmount) || fields.refundAmount < 0) {
      return 'El valor reembolsado es obligatorio para marcar la devolución como "Aceptada y reembolsada"'
    }
    if (!fields.refundMethod?.trim()) {
      return 'El medio de reembolso es obligatorio para marcar la devolución como "Aceptada y reembolsada"'
    }
    if (!fields.note?.trim()) {
      return 'Debes registrar una nota con el resultado de la inspección y el detalle del reembolso'
    }
  }

  return null
}
