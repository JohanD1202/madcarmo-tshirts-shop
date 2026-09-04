import { createClient } from '@/lib/supabase/server'
import { sanitizeIlikeSearchTerm, quoteOrFilterValue } from '@/lib/utils/search_filter'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleError, AppError } from '@/lib/errors/app_error'
import { PQRSF_STATUS_VALUES, PQRSF_ACTIVE_STATUSES } from '@/lib/pqrsf/pqrsf_constants'
import { isValidPqrsfStatusTransition } from '@/lib/pqrsf/pqrsf_status_rules'
import { pqrsfDeadlineFilterRange, type PqrsfDeadlineFilter } from '@/lib/pqrsf/pqrsf_deadline'
import type {
  CreatePqrsfParams,
  CreatePqrsfResult,
  PqrsfListItem,
  PqrsfDetail,
  PqrsfStatus,
  CustomerPqrsfItem,
  PublicPqrsfLookup,
} from '@/types/database'

const DEFAULT_PAGE_SIZE = 20

const LIST_COLUMNS = 'id, radicado, full_name, case_type, reason, status, created_at'
const DETAIL_COLUMNS =
  'id, radicado, profile_id, full_name, document_type, document_number, email, phone, case_type, reason, subject, details, status, response_message, responded_at, responded_by, created_at, updated_at'

// ============================================================
// Creación (formulario /contacto)
// ============================================================
// Pasa SIEMPRE por la RPC create_pqrsf (SECURITY DEFINER): es la única vía
// de inserción (no hay policy de INSERT para anon/authenticated). El
// cliente de sesión sirve tanto para invitados como para usuarios
// autenticados — la RPC está otorgada a anon y authenticated, y resuelve
// profile_id/order_id internamente desde auth.uid(), nunca desde estos
// parámetros.
export async function createPqrsf(params: CreatePqrsfParams): Promise<CreatePqrsfResult> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_pqrsf', {
    p_full_name: params.fullName,
    p_document_type: params.documentType,
    p_document_number: params.documentNumber,
    p_email: params.email,
    p_phone: params.phone,
    p_case_type: params.caseType,
    p_reason: params.reason,
    p_subject: params.subject,
    p_details: params.details,
  })

  handleError(error)

  const row = Array.isArray(data) ? data[0] : data
  if (!row?.radicado || !row?.id) {
    throw new AppError('No se pudo registrar la solicitud', 'PQRSF_CREATE_FAILED')
  }

  return { id: row.id as string, radicado: row.radicado as string }
}

// ============================================================
// Panel Admin — listado
// ============================================================
export type AdminPqrsfFilters = { search?: string; status?: PqrsfStatus; plazo?: PqrsfDeadlineFilter }
export type AdminPqrsfPageParams = { page: number; pageSize: number }
export type AdminPqrsfPageResult = { items: PqrsfListItem[]; total: number }

// Búsqueda por radicado, nombre o correo del solicitante (todos columnas de
// pqrsf, sin joins). La coma se escapa por el mismo motivo que en
// orders_service.buildOrdersSearchFilter: `.or()` la usa como separador.
// SEGURIDAD (Fase 2 · M3): término saneado con allowlist estricta antes de
// interpolarlo en el filtro `.or()` de PostgREST. null si queda vacío.
function buildPqrsfSearchFilter(search: string): string | null {
  const term = sanitizeIlikeSearchTerm(search)
  if (!term) return null
  return `radicado.ilike.%${term}%,full_name.ilike.%${term}%,email.ilike.%${term}%`
}

// RLS: la policy "admin manages all pqrsf" (public.is_admin()) deja que el
// cliente de sesión de un admin lea todo — mismo enfoque que
// getAdminOrdersPage.
export async function getAdminPqrsfPage(
  filters: AdminPqrsfFilters,
  params: Partial<AdminPqrsfPageParams> = {}
): Promise<AdminPqrsfPageResult> {
  const supabase = await createClient()
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  let query = supabase
    .from('pqrsf')
    .select(LIST_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)

  if (filters.status) query = query.eq('status', filters.status)
  const searchFilter = filters.search?.trim() ? buildPqrsfSearchFilter(filters.search.trim()) : null
  if (searchFilter) query = query.or(searchFilter)

  // Filtro por plazo (FASE 12): mismos rangos que el semáforo del card. Se
  // traduce a un rango sobre created_at (pqrsfDeadlineFilterRange invierte la
  // fórmula del plazo), así el filtrado y la paginación siguen en Postgres y
  // el resultado es coherente con el color mostrado en cada card.
  if (filters.plazo) {
    const { gte, lt } = pqrsfDeadlineFilterRange(filters.plazo)
    if (gte) query = query.gte('created_at', gte)
    if (lt) query = query.lt('created_at', lt)
  }

  const { data, error, count } = await query
  handleError(error)

  return { items: (data ?? []) as PqrsfListItem[], total: count ?? 0 }
}

// ============================================================
// Panel Admin — detalle
// ============================================================
export async function getAdminPqrsfDetail(id: string): Promise<PqrsfDetail | null> {
  const supabase = await createClient()

  const { data, error } = await supabase.from('pqrsf').select(DETAIL_COLUMNS).eq('id', id).maybeSingle()
  handleError(error)
  if (!data) return null

  const row = data as Omit<PqrsfDetail, 'history'>

  // Bitácora de estados (public.pqrsf_status_history) — la escribe sola un
  // trigger. Mismo criterio que el historial de devoluciones. Best-effort:
  // si la consulta falla (p. ej. la migración aún no se aplicó), el detalle
  // se muestra igual con el historial vacío en vez de romper la página.
  let history: PqrsfDetail['history'] = []
  try {
    const { data: historyRows, error: historyError } = await supabase
      .from('pqrsf_status_history')
      .select('id, pqrsf_id, status, previous_status, created_at')
      .eq('pqrsf_id', id)
      .order('created_at', { ascending: true })
    if (!historyError && historyRows) history = historyRows as PqrsfDetail['history']
  } catch {
    // sin historial disponible
  }

  return { ...row, history }
}

// ============================================================
// Panel Admin — responder la PQRSF (En revisión -> Respondida)
// ============================================================
// Única vía para pasar a "Respondida": la RPC respond_pqrsf (SECURITY
// DEFINER) exige is_admin(), estado actual 'en_revision' y respuesta no
// vacía; registra response_message/responded_at/responded_by y mueve el
// estado en un solo UPDATE. La autorización real la refuerza requireAdmin()
// en la Server Action.
export async function respondPqrsf(id: string, message: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('respond_pqrsf', { p_id: id, p_message: message })
  handleError(error)
}

// ============================================================
// Panel Admin — cambio de estado (FASE 3 / FASE 4)
// ============================================================
// Solo el estado es mutable (trigger pqrsf_prevent_non_status_change) y solo
// hacia adelante (trigger pqrsf_prevent_status_regression + este check). La
// autorización real la hace requireAdmin() en la Server Action; acá se valida
// que (a) el destino sea un estado existente y (b) la transición desde el
// estado actual sea válida — misma máquina que ofrece el <select> del admin
// (PQRSF_STATUS_TRANSITIONS), nunca se confía solo en el frontend.
export async function updatePqrsfStatus(id: string, status: PqrsfStatus): Promise<void> {
  if (!PQRSF_STATUS_VALUES.includes(status)) {
    throw new AppError('Estado de PQRSF inválido', 'INVALID_PQRSF_STATUS')
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('pqrsf')
    .select('status')
    .eq('id', id)
    .maybeSingle()
  handleError(currentError)
  if (!current) throw new AppError('PQRSF no encontrada', 'PQRSF_NOT_FOUND', 404)

  const currentStatus = (current as { status: PqrsfStatus }).status
  if (currentStatus === status) return // no-op: nada que cambiar

  if (!isValidPqrsfStatusTransition(currentStatus, status)) {
    throw new AppError(
      'No se puede retroceder ni saltar el estado de una PQRSF: el flujo solo avanza recibida → en revisión → respondida → cerrada',
      'INVALID_PQRSF_STATUS_TRANSITION'
    )
  }

  const { error } = await supabase.from('pqrsf').update({ status }).eq('id', id)
  handleError(error)
}

// ============================================================
// Consulta pública de estado (FASE 9) — /contacto
// ============================================================
// Pasa SIEMPRE por la RPC get_pqrsf_status (SECURITY DEFINER, otorgada a anon
// y authenticated). El navegador NUNCA consulta la tabla pqrsf directamente:
// la RPC exige identificación + radicado exactos y devuelve solo el whitelist
// de columnas seguras (ver 20261008000000). Sin match -> null (la UI muestra
// el mismo mensaje genérico, sin revelar PQRSF ajenas).
export async function getPqrsfStatusLookup(
  documentNumber: string,
  radicado: string
): Promise<PublicPqrsfLookup | null> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_pqrsf_status', {
    p_document_number: documentNumber,
    p_radicado: radicado,
  })
  handleError(error)

  return (data as PublicPqrsfLookup | null) ?? null
}

// ============================================================
// Admin → Clientes — PQRS activas del cliente (FASE 11)
// ============================================================
// "Activas" = todavía no cerradas. Se busca por profile_id (cuenta) y/o por
// correo (contactos sin cuenta) — un mismo cliente puede haber enviado
// PQRSF como invitado antes de crear su cuenta. createAdminClient() porque
// la ficha de Cliente ya corre con service_role (ver
// app/admin/clientes/[id]/page.tsx) y un contacto sin cuenta no tiene
// profile_id que cruzar con auth.uid().
export async function getActivePqrsfByCustomer(identity: {
  profileId: string | null
  email: string | null
}): Promise<CustomerPqrsfItem[]> {
  const conditions: string[] = []
  if (identity.profileId) conditions.push(`profile_id.eq.${identity.profileId}`)
  if (identity.email) conditions.push(`email.eq.${quoteOrFilterValue(identity.email.trim().toLowerCase())}`)
  if (conditions.length === 0) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('pqrsf')
    .select('id, radicado, case_type, reason, status, created_at')
    .or(conditions.join(','))
    .in('status', PQRSF_ACTIVE_STATUSES)
    .order('created_at', { ascending: false })

  handleError(error)
  return (data ?? []) as CustomerPqrsfItem[]
}
