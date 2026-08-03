import { createClient } from '@/lib/supabase/client'
import type { CreateCheckoutOrderParams, CreateCheckoutOrderResult } from '@/types/database'

// Única capa de este flujo que toca Supabase directamente — ni los
// componentes de checkout ni checkout_order.ts (orquestación) ni
// checkout_order_payload.ts (armado de payloads) hacen llamadas propias.

export async function hasActiveSession(): Promise<boolean> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user !== null
}

// orders + order_items + payment se crean en una sola llamada a la RPC
// create_checkout_order (ver
// supabase/migrations/20260803000000_checkout_create_order_rpc.sql):
// corre como una única transacción de Postgres (atómica de verdad, no una
// compensación manual desde el cliente) y además es la única forma en que
// `payment` puede recibir un INSERT — esa tabla no tiene policy de INSERT
// para el rol customer, solo la función (SECURITY DEFINER) puede escribir
// ahí.
export async function callCreateCheckoutOrderRpc(params: CreateCheckoutOrderParams): Promise<CreateCheckoutOrderResult> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('create_checkout_order', params).single()

  if (error || !data) {
    throw new Error(error?.message ?? 'No se pudo crear el pedido')
  }

  // El cliente de Supabase no está tipado contra el esquema generado (ver
  // createClient en lib/supabase/client.ts, sin genérico Database, mismo
  // patrón que el resto del proyecto), así que `data` sale como `{}` —
  // CreateCheckoutOrderResult documenta la forma real que devuelve la RPC.
  return data as CreateCheckoutOrderResult
}
