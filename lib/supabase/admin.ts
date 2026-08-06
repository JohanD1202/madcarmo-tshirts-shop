import { createClient as createSupabaseClient } from '@supabase/supabase-js'

// Cliente con la service_role key: se salta RLS y puede llamar RPCs
// restringidas a `service_role` (ej. get_admin_emails, ver
// 20260806000000_order_email_notifications.sql). SOLO para código de
// servidor de confianza (nunca en un componente 'use client' ni expuesto a
// través de una prop): a diferencia de lib/supabase/client.ts y
// lib/supabase/server.ts, este cliente ignora por completo las policies de
// RLS. persistSession/autoRefreshToken van en false porque este cliente no
// representa la sesión de ningún usuario — es una credencial de servicio de
// un solo uso por invocación.
export const createAdminClient = () =>
  createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
