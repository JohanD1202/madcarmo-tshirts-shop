import { ORDER_STATUS_TRANSITIONS } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'

// Módulo puro (sin Supabase, sin 'use server'/'use client') a propósito:
// tanto OrderStatusManager.tsx ('use client', para no ofrecer una opción
// inalcanzable en el select) como updateOrderStatus en orders_service.ts
// (servidor, la validación real) importan estas mismas funciones — una sola
// implementación de la máquina de estados, nunca dos copias que puedan
// desincronizarse.

export function isValidOrderStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to)
}

export type OrderStatusChangeFields = {
  trackingNumber?: string | null
  carrierInfo?: string | null
}

// Campos obligatorios según el estado DESTINO (ver requisito "Empacado ->
// Enviado: dos campos obligatorios"). Devuelve el primer mensaje de error
// encontrado, o null si los campos están completos para ese destino. Solo
// 'shipped' exige algo hoy — 'packed' no tiene campos obligatorios (la foto
// es opcional, ver requisito 5).
export function validateOrderStatusChangeFields(to: OrderStatus, fields: OrderStatusChangeFields): string | null {
  if (to === 'shipped') {
    if (!fields.trackingNumber?.trim()) {
      return 'El número de guía es obligatorio para marcar el pedido como enviado'
    }
    if (!fields.carrierInfo?.trim()) {
      return 'La información de la transportadora es obligatoria para marcar el pedido como enviado'
    }
  }

  return null
}
