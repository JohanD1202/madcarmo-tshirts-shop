import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { AnalyticsPeriod } from '@/lib/services/admin_analytics_service'
import {
  computeNpsStats,
  interpretNps,
  motivationDistribution,
  searchResultDistribution,
  type NpsStats,
  type NpsInterpretation,
  type DistributionRow,
  type NormalizedSurvey,
} from '@/lib/surveys/survey_constants'

// ============================================================
// Creación — modal público "Cuéntanos tu experiencia"
// ============================================================
// Pasa SIEMPRE por la RPC create_satisfaction_survey (SECURITY DEFINER): es
// la única vía de inserción (no hay policy de INSERT para anon/authenticated,
// ver 20261015000000_satisfaction_survey_nps_system.sql). El cliente de
// sesión sirve tanto para invitados como para usuarios autenticados — la RPC
// resuelve user_id internamente desde auth.uid(), nunca desde estos
// parámetros. No devuelve datos.
export async function createSatisfactionSurvey(input: NormalizedSurvey): Promise<void> {
  const supabase = await createClient()

  const { error } = await supabase.rpc('create_satisfaction_survey', {
    p_nps_score: input.npsScore,
    p_purchase_motivations: input.purchaseMotivations,
    p_search_result: input.searchResult,
    p_improvement_message: input.improvementMessage,
  })

  handleError(error)
}

// ============================================================
// Panel Admin -> Analytics -> "Encuestas de satisfacción"
// ============================================================
// Lectura SOLO servidor. La página (app/admin/analytics/page.tsx) ya llama a
// requireAdmin(); acá se usa el cliente de SESIÓN (createClient), así que la
// RLS `admin reads satisfaction surveys` (public.is_admin()) es la que
// autoriza de verdad la lectura — nunca el service_role, nunca ocultar UI.

export type SatisfactionCommentRow = { message: string; createdAt: string }

export type SatisfactionDashboard = {
  period: AnalyticsPeriod
  stats: NpsStats
  interpretation: NpsInterpretation | null
  motivations: DistributionRow[]
  searchResults: DistributionRow[]
  comments: SatisfactionCommentRow[]
}

export type SatisfactionResult =
  | { ok: true; data: SatisfactionDashboard }
  | { ok: false }

// Máximo de comentarios recientes a mostrar en el panel.
const COMMENTS_LIMIT = 25
// Cota dura de filas a traer para agregar en memoria. La encuesta es de bajo
// volumen; si algún día crece por encima de esto, este número obliga a mover
// la agregación a una RPC SQL sin cambiar esta interfaz.
const MAX_ROWS = 5000

// Cota temporal del período, alineada 1:1 con el selector de Analytics
// (admin_analytics_service: 'hoy' | '7d' | '30d'). Colombia no tiene horario
// de verano, así que el offset -05:00 es estable: "hoy" arranca a medianoche
// de Bogotá; 7d/30d son ventanas móviles hasta ahora.
function periodCutoffIso(period: AnalyticsPeriod): string {
  const nowMs = Date.now()
  const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000

  if (period === 'hoy') {
    const shifted = new Date(nowMs - BOGOTA_OFFSET_MS)
    shifted.setUTCHours(0, 0, 0, 0)
    return new Date(shifted.getTime() + BOGOTA_OFFSET_MS).toISOString()
  }

  const days = period === '30d' ? 30 : 7
  return new Date(nowMs - days * 24 * 60 * 60 * 1000).toISOString()
}

type SurveyStatsRow = {
  nps_score: number | null
  purchase_motivations: string[] | null
  search_result: string | null
  improvement_message: string | null
  created_at: string
}

// Nunca lanza: devuelve { ok: false } ante cualquier fallo (misma convención
// que getAdminAnalyticsDashboard / getAdminSearchConsoleDashboard), así que un
// problema con esta sección no puede tumbar el resto del panel Analytics.
export async function getSatisfactionSurveyDashboard(
  period: AnalyticsPeriod
): Promise<SatisfactionResult> {
  try {
    const supabase = await createClient()
    const cutoff = periodCutoffIso(period)

    const { data, error } = await supabase
      .from('satisfaction_surveys')
      .select('nps_score, purchase_motivations, search_result, improvement_message, created_at')
      .gte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS)

    if (error) {
      console.error('[satisfaction] no se pudo leer satisfaction_surveys:', error.message)
      return { ok: false }
    }

    const rows = (data ?? []) as SurveyStatsRow[]

    const stats = computeNpsStats(rows.map((row) => Number(row.nps_score)))
    const motivations = motivationDistribution(
      rows.map((row) => (Array.isArray(row.purchase_motivations) ? row.purchase_motivations.map(String) : []))
    )
    const searchResults = searchResultDistribution(rows.map((row) => String(row.search_result ?? '')))

    const comments: SatisfactionCommentRow[] = rows
      .filter(
        (row): row is SurveyStatsRow & { improvement_message: string } =>
          typeof row.improvement_message === 'string' && row.improvement_message.trim().length > 0
      )
      .slice(0, COMMENTS_LIMIT)
      .map((row) => ({ message: row.improvement_message, createdAt: row.created_at }))

    return {
      ok: true,
      data: {
        period,
        stats,
        interpretation: interpretNps(stats.nps),
        motivations,
        searchResults,
        comments,
      },
    }
  } catch (err) {
    console.error(
      '[satisfaction] error inesperado en el dashboard:',
      err instanceof Error ? err.message : 'desconocido'
    )
    return { ok: false }
  }
}

export function isSatisfactionDashboardEmpty(data: SatisfactionDashboard): boolean {
  return data.stats.total === 0
}
