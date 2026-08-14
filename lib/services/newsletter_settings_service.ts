import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'

// public.newsletter_settings (ver
// 20260821000000_newsletter_first_purchase_discount.sql): fila única
// (id = 1) con el % del descuento de primera compra del Newsletter. RLS
// permite SELECT público (el popup y el checkout necesitan leerlo sin
// sesión) y reserva el UPDATE a public.is_admin() — así que el cliente de
// sesión normal alcanza para ambas operaciones, sin necesitar
// createAdminClient() como sí hace falta para newsletter_subscribers (esa
// tabla es RLS deny-all).

const DEFAULT_DISCOUNT_PERCENTAGE = 20

// Único punto de lectura del % vigente — usado tanto por
// getNewsletterPromoConfig (popup) como por la vista previa del checkout
// (getNewsletterCheckoutBenefitAction). El cálculo que de verdad se cobra
// vuelve a leer esta misma tabla, pero dentro de create_checkout_order en
// Postgres (SECURITY DEFINER), no a través de esta función.
export async function getNewsletterDiscountPercentage(): Promise<number> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('newsletter_settings')
    .select('discount_percentage')
    .eq('id', 1)
    .maybeSingle()

  handleError(error)

  return (data?.discount_percentage as number | undefined) ?? DEFAULT_DISCOUNT_PERCENTAGE
}

// Solo alcanzable en la práctica por un admin: la policy "admin manages
// newsletter settings" (public.is_admin()) rechaza el UPDATE para
// cualquier otro rol — updateNewsletterDiscountAction además llama a
// requireAdmin() antes de invocar esto, doble guarda igual que el resto de
// mutaciones de Admin -> Promociones.
export async function updateNewsletterDiscountPercentage(percentage: number): Promise<number> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('newsletter_settings')
    .update({ discount_percentage: percentage })
    .eq('id', 1)
    .select('discount_percentage')
    .single()

  if (error) throw new AppError('No se pudo guardar el descuento del Newsletter', error.code)

  return data.discount_percentage as number
}
