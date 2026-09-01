import { PQRSF_STATUS_TRANSITIONS } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfStatus } from '@/types/database'

// Módulo puro (sin Supabase, sin 'use server'/'use client') a propósito:
// tanto PqrsfStatusManager.tsx ('use client', para no ofrecer una opción
// inalcanzable en el select) como updatePqrsfStatus en pqrsf_service.ts
// (servidor, la validación real, además del trigger DB) importan esta misma
// función — una sola implementación del flujo de estados, nunca dos copias que
// puedan desincronizarse. Espejo de lib/orders/order_status_rules.ts.

// Solo hacia adelante: recibida -> en_revision -> respondida -> cerrada.
// Retroceder (o cualquier salto que no esté en PQRSF_STATUS_TRANSITIONS) es
// inválido. Mantener el estado igual (from === to) NO es una transición y no
// pasa por acá.
export function isValidPqrsfStatusTransition(from: PqrsfStatus, to: PqrsfStatus): boolean {
  return PQRSF_STATUS_TRANSITIONS[from]?.includes(to) ?? false
}
