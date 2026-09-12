// ============================================================
// Encuesta de satisfacción + NPS — constantes, validación y matemática
// ============================================================
// Módulo PURO (sin IO, sin 'use server' / 'use client'): lo comparten el
// formulario del modal (cliente), la Server Action (validación server-side)
// y el servicio de Analytics del Admin (agregación). Es la fuente de verdad
// única de los valores permitidos — reflejados también en los CHECK de
// supabase/migrations/20261015000000_satisfaction_survey_nps_system.sql.

// ------------------------------------------------------------
// Pregunta 1 — ¿Qué te motivaría a comprar? (selección múltiple)
// ------------------------------------------------------------
export const PURCHASE_MOTIVATION_OPTIONS = [
  { value: 'mejores_precios', label: 'Mejores precios' },
  { value: 'mas_tallas_colores', label: 'Más tallas y colores' },
  { value: 'variedad_producto', label: 'Variedad de producto' },
  { value: 'mejores_fotos_descripciones', label: 'Mejores fotos o descripciones' },
  { value: 'mas_metodos_pago', label: 'Más métodos de pago' },
  { value: 'mas_opciones_entrega', label: 'Más opciones de entrega' },
  { value: 'planes_fidelizacion', label: 'Planes de fidelización' },
] as const

export type PurchaseMotivation = (typeof PURCHASE_MOTIVATION_OPTIONS)[number]['value']

export const PURCHASE_MOTIVATION_VALUES: PurchaseMotivation[] =
  PURCHASE_MOTIVATION_OPTIONS.map((o) => o.value)

const PURCHASE_MOTIVATION_LABELS = new Map<string, string>(
  PURCHASE_MOTIVATION_OPTIONS.map((o) => [o.value, o.label])
)

export function purchaseMotivationLabel(value: string): string {
  return PURCHASE_MOTIVATION_LABELS.get(value) ?? value
}

export function isPurchaseMotivation(value: unknown): value is PurchaseMotivation {
  return typeof value === 'string' && PURCHASE_MOTIVATION_LABELS.has(value)
}

// ------------------------------------------------------------
// Pregunta 2 — ¿Encontraste lo que buscabas? (una sola opción)
// ------------------------------------------------------------
export const SEARCH_RESULT_OPTIONS = [
  { value: 'si_encontre', label: 'Sí, encontré' },
  { value: 'si_pero_no_talla_color', label: 'Sí, pero no mi talla/color' },
  { value: 'no_encontre', label: 'No encontré' },
  { value: 'no_convencieron_precios', label: 'No me convencieron los precios' },
  { value: 'solo_mirando', label: 'Solo estaba mirando' },
] as const

export type SearchResult = (typeof SEARCH_RESULT_OPTIONS)[number]['value']

export const SEARCH_RESULT_VALUES: SearchResult[] = SEARCH_RESULT_OPTIONS.map((o) => o.value)

const SEARCH_RESULT_LABELS = new Map<string, string>(
  SEARCH_RESULT_OPTIONS.map((o) => [o.value, o.label])
)

export function searchResultLabel(value: string): string {
  return SEARCH_RESULT_LABELS.get(value) ?? value
}

export function isSearchResult(value: unknown): value is SearchResult {
  return typeof value === 'string' && SEARCH_RESULT_LABELS.has(value)
}

// ------------------------------------------------------------
// Pregunta 3 — NPS (0 a 10, obligatorio)
// ------------------------------------------------------------
export const NPS_MIN = 0
export const NPS_MAX = 10
export const NPS_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

export function isValidNpsScore(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= NPS_MIN &&
    value <= NPS_MAX
  )
}

export type NpsCategory = 'detractor' | 'passive' | 'promoter'

// 0–6 → detractor · 7–8 → pasivo · 9–10 → promotor
export function npsCategory(score: number): NpsCategory {
  if (score >= 9) return 'promoter'
  if (score >= 7) return 'passive'
  return 'detractor'
}

// ------------------------------------------------------------
// Pregunta 4 — comentario (opcional)
// ------------------------------------------------------------
export const IMPROVEMENT_MESSAGE_MAX_LENGTH = 2000

// Normaliza el texto libre: unifica saltos de línea, colapsa espacios y
// líneas en blanco repetidas, recorta extremos y acota la longitud. Devuelve
// null si queda vacío (la pregunta es opcional).
export function normalizeImprovementMessage(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const collapsed = raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (collapsed.length === 0) return null
  return collapsed.slice(0, IMPROVEMENT_MESSAGE_MAX_LENGTH)
}

// ------------------------------------------------------------
// Validación + normalización del payload completo (server-side)
// ------------------------------------------------------------
export type SurveyInput = {
  npsScore: number | null
  purchaseMotivations: string[]
  searchResult: string | null
  improvementMessage: string | null
}

export type SurveyFieldKey =
  | 'npsScore'
  | 'purchaseMotivations'
  | 'searchResult'
  | 'improvementMessage'

export type SurveyFieldErrors = Partial<Record<SurveyFieldKey, string>>

export type NormalizedSurvey = {
  npsScore: number
  purchaseMotivations: PurchaseMotivation[]
  searchResult: SearchResult
  improvementMessage: string | null
}

export type SurveyValidationResult =
  | { ok: true; value: NormalizedSurvey }
  | { ok: false; fieldErrors: SurveyFieldErrors }

// NUNCA se confía en la validación del formulario del modal: esta función es
// la autoritativa (la usa la Server Action). La RPC create_satisfaction_survey
// repite las comprobaciones críticas como tercera capa en la base de datos.
export function validateSurveyInput(input: SurveyInput): SurveyValidationResult {
  const fieldErrors: SurveyFieldErrors = {}

  // P1: allowlist estricta + dedup + al menos una.
  const motivations = Array.from(
    new Set(
      (Array.isArray(input.purchaseMotivations) ? input.purchaseMotivations : [])
        .map((v) => String(v))
    )
  ).filter(isPurchaseMotivation)
  if (motivations.length === 0) {
    fieldErrors.purchaseMotivations = 'Selecciona al menos una opción.'
  }

  // P2: una de las 5 opciones.
  if (!isSearchResult(input.searchResult)) {
    fieldErrors.searchResult = 'Selecciona una opción.'
  }

  // P3: entero 0..10, obligatorio.
  if (!isValidNpsScore(input.npsScore)) {
    fieldErrors.npsScore = 'Selecciona una puntuación del 0 al 10.'
  }

  // P4: opcional. Solo se normaliza/acota; nunca falla por longitud.
  const improvementMessage = normalizeImprovementMessage(input.improvementMessage)

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors }
  }

  return {
    ok: true,
    value: {
      npsScore: input.npsScore as number,
      purchaseMotivations: motivations,
      searchResult: input.searchResult as SearchResult,
      improvementMessage,
    },
  }
}

// ------------------------------------------------------------
// Cálculo del NPS
// ------------------------------------------------------------
export type NpsStats = {
  total: number
  promoters: number
  passives: number
  detractors: number
  // 0..100, redondeado a 1 decimal.
  promoterPct: number
  passivePct: number
  detractorPct: number
  // NPS = %Promotores − %Detractores, entero, acotado a [-100, 100].
  // null cuando total === 0 (sin respuestas): nunca NaN / Infinity.
  nps: number | null
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

// Recibe la lista de puntuaciones NPS crudas (una por respuesta). Filtra
// primero las inválidas, así una fila corrupta nunca contamina el cálculo.
// Con 0 respuestas devuelve todo en cero y nps = null: la división nunca se
// ejecuta, no hay NaN ni Infinity.
export function computeNpsStats(scores: readonly number[]): NpsStats {
  const valid = scores.filter(isValidNpsScore)
  const total = valid.length

  let promoters = 0
  let passives = 0
  let detractors = 0
  for (const score of valid) {
    const category = npsCategory(score)
    if (category === 'promoter') promoters += 1
    else if (category === 'passive') passives += 1
    else detractors += 1
  }

  if (total === 0) {
    return {
      total: 0,
      promoters: 0,
      passives: 0,
      detractors: 0,
      promoterPct: 0,
      passivePct: 0,
      detractorPct: 0,
      nps: null,
    }
  }

  const promoterPct = (promoters / total) * 100
  const passivePct = (passives / total) * 100
  const detractorPct = (detractors / total) * 100

  return {
    total,
    promoters,
    passives,
    detractors,
    promoterPct: round1(promoterPct),
    passivePct: round1(passivePct),
    detractorPct: round1(detractorPct),
    nps: clamp(Math.round(promoterPct - detractorPct), -100, 100),
  }
}

// Texto listo para pantalla: "+42", "0", "-17" o "—" cuando no hay datos.
export function formatNps(nps: number | null): string {
  if (nps === null) return '—'
  if (nps > 0) return `+${nps}`
  return String(nps)
}

// ------------------------------------------------------------
// Interpretación amigable del NPS (guía para Madcarmo, no una norma universal)
// ------------------------------------------------------------
export type NpsInterpretation = {
  band: 'negativo' | '0-30' | '31-50' | '51-70' | '71-100'
  headline: string
  detail: string
}

export const NPS_INTERPRETATION_DISCLAIMER =
  'Estas franjas son una guía interpretativa para Madcarmo, no una norma legal ni un estándar universal.'

// Cambia dinámicamente según el NPS real. null cuando no hay NPS todavía.
export function interpretNps(nps: number | null): NpsInterpretation | null {
  if (nps === null) return null

  if (nps < 0) {
    return {
      band: 'negativo',
      headline: 'Hay más detractores que promotores. Se requiere atención.',
      detail:
        'Más personas restarían recomendaciones de las que sumarían. Conviene revisar los comentarios y la pregunta "¿encontraste lo que buscabas?" para entender qué está fallando y priorizarlo.',
    }
  }

  if (nps <= 30) {
    return {
      band: '0-30',
      headline: 'Resultado positivo, pero con oportunidades importantes de mejora.',
      detail:
        'Hay más promotores que detractores, aunque todavía queda un grupo grande de respuestas pasivas y detractoras por convertir en experiencias positivas.',
    }
  }

  if (nps <= 50) {
    return {
      band: '31-50',
      headline: 'Buen nivel de recomendación.',
      detail:
        'La mayoría de las personas que respondieron son promotoras de Madcarmo, aunque todavía existe margen para convertir respuestas pasivas y detractoras en experiencias positivas.',
    }
  }

  if (nps <= 70) {
    return {
      band: '51-70',
      headline: 'Excelente nivel de recomendación.',
      detail:
        'Una proporción muy alta de quienes respondieron recomendarían Madcarmo. La prioridad es sostener lo que funciona y atender a los pocos detractores.',
    }
  }

  return {
    band: '71-100',
    headline: 'Nivel excepcional de recomendación.',
    detail:
      'Casi todas las respuestas provienen de promotores. Es un resultado poco común; el foco pasa a ser mantenerlo en el tiempo.',
  }
}

// ------------------------------------------------------------
// Distribuciones (para el panel de Analytics)
// ------------------------------------------------------------
export type DistributionRow = {
  value: string
  label: string
  count: number
  // % respecto al total de respuestas. En P1 (múltiple) puede sumar más de
  // 100 entre todas las filas; en P2 (única) suma ~100.
  pct: number
}

// P1 — cada fila es el array de motivaciones de una respuesta. El % es
// "porcentaje de respuestas que eligieron esta opción". Ordenado por cantidad.
export function motivationDistribution(responseMotivations: readonly string[][]): DistributionRow[] {
  const counts = new Map<string, number>()
  for (const motivations of responseMotivations) {
    for (const value of motivations) {
      if (isPurchaseMotivation(value)) {
        counts.set(value, (counts.get(value) ?? 0) + 1)
      }
    }
  }
  const totalResponses = responseMotivations.length
  return PURCHASE_MOTIVATION_VALUES.map((value) => {
    const count = counts.get(value) ?? 0
    return {
      value,
      label: purchaseMotivationLabel(value),
      count,
      pct: totalResponses === 0 ? 0 : round1((count / totalResponses) * 100),
    }
  }).sort((a, b) => b.count - a.count)
}

// P2 — una respuesta por fila. El % suma ~100. Ordenado por cantidad.
export function searchResultDistribution(values: readonly string[]): DistributionRow[] {
  const counts = new Map<string, number>()
  for (const value of values) {
    if (isSearchResult(value)) {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }
  const total = values.length
  return SEARCH_RESULT_VALUES.map((value) => {
    const count = counts.get(value) ?? 0
    return {
      value,
      label: searchResultLabel(value),
      count,
      pct: total === 0 ? 0 : round1((count / total) * 100),
    }
  }).sort((a, b) => b.count - a.count)
}
