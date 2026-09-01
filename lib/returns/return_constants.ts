import type { ReturnReason, ReturnStatus } from '@/types/database'

// ============================================================
// Catálogos del sistema de devoluciones (Mi Cuenta + Panel Admin)
// ============================================================
// Única fuente de verdad de opciones, etiquetas y flujo de estados. Los
// VALORES coinciden con los CHECK de public.returns / public.return_items
// (ver 20261009000000_returns_system.sql) — si cambian acá, cambian allá
// con una nueva migración. Mismo patrón que lib/pqrsf/pqrsf_constants.ts y
// lib/constants/order_status.ts.

// ---------- Número de devolución ----------
export const RETURN_NUMBER_PREFIX = 'DEV-MDC-'
// Formato DEV-MDC-0001 (mínimo 4 dígitos, admite más si la secuencia crece).
export const RETURN_NUMBER_REGEX = /^DEV-MDC-\d{4,}$/

export function isValidReturnNumber(value: string): boolean {
  return RETURN_NUMBER_REGEX.test(value.trim().toUpperCase())
}

// ---------- Ventana de solicitud ----------
// Días hábiles desde la entrega (delivered_at). Espejo de la llamada
// within_business_days(delivered_at, 5) en create_return.
export const RETURN_WINDOW_BUSINESS_DAYS = 5

// ---------- Motivos (por línea) ----------
export const RETURN_REASON_OPTIONS: { value: ReturnReason; label: string }[] = [
  { value: 'talla_incorrecta', label: 'Cambio de talla - No me sirve la que pedí' },
  { value: 'color_incorrecto', label: 'Cambio de color - No me gustó el color' },
  { value: 'producto_equivocado', label: 'Recibí un producto equivocado' },
  { value: 'producto_averiado', label: 'Producto averiado en el transporte' },
  { value: 'defecto_fabrica', label: 'Defecto de fábrica' },
  { value: 'no_cumple_descripcion', label: 'No cumple lo descrito en la página' },
  { value: 'retracto', label: 'Derecho de retracto (ya no lo quiero)' },
  { value: 'otro', label: 'Otro' },
]

export const RETURN_REASON_VALUES = RETURN_REASON_OPTIONS.map((o) => o.value)

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = Object.fromEntries(
  RETURN_REASON_OPTIONS.map((o) => [o.value, o.label])
) as Record<ReturnReason, string>

// Motivos que exigen adjuntar al menos una foto de evidencia (paso 5 del
// flujo). El resto la deja opcional.
export const RETURN_REASONS_REQUIRING_EVIDENCE: ReturnReason[] = [
  'producto_equivocado',
  'producto_averiado',
  'defecto_fabrica',
  'no_cumple_descripcion',
]

export function reasonRequiresEvidence(reason: ReturnReason): boolean {
  return RETURN_REASONS_REQUIRING_EVIDENCE.includes(reason)
}

// ---------- Adjuntos (fotos + videos) ----------
// Límite TOTAL de archivos por devolución — cualquier combinación de fotos
// y videos (no 5 de cada uno). Espejo del check en create_return
// (20261009000003) y en createReturnAction.
export const RETURN_EVIDENCE_MIN_FILES = 1
export const RETURN_EVIDENCE_MAX_FILES = 5

// Mime types aceptados por el bucket privado `return-evidence`
// (20261009000003_returns_evidence_media.sql) — se usan tal cual en el
// atributo `accept` del <input type="file"> del asistente.
export const RETURN_EVIDENCE_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const
export const RETURN_EVIDENCE_VIDEO_MIME = ['video/mp4', 'video/quicktime', 'video/webm'] as const
export const RETURN_EVIDENCE_ACCEPT_ATTR = [
  ...RETURN_EVIDENCE_IMAGE_MIME,
  ...RETURN_EVIDENCE_VIDEO_MIME,
].join(',')

// Topes de tamaño por tipo (el bucket topa a 50 MB globalmente; para las
// imágenes se conserva el límite histórico de 10 MB).
export const RETURN_EVIDENCE_IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const RETURN_EVIDENCE_VIDEO_MAX_BYTES = 50 * 1024 * 1024

const RETURN_EVIDENCE_VIDEO_EXTS = ['mp4', 'mov', 'm4v', 'qt', 'webm']

// ¿La ruta de un objeto de `return-evidence` corresponde a un video? Se
// decide por extensión (return_item_evidence solo guarda storage_path;
// las rutas se crean como `<uid>/<uuid>.<ext>`).
export function isReturnEvidenceVideo(pathOrUrl: string): boolean {
  const withoutQuery = pathOrUrl.split('?')[0]
  const ext = withoutQuery.split('.').pop()?.toLowerCase() ?? ''
  return RETURN_EVIDENCE_VIDEO_EXTS.includes(ext)
}

// Mime type a partir de la extensión, para el `contentType` del upload
// cuando el navegador no lo informa (File.type vacío en algunos casos).
export function returnEvidenceMimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'png':
      return 'image/png'
    case 'webp':
      return 'image/webp'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'mp4':
    case 'm4v':
      return 'video/mp4'
    case 'mov':
    case 'qt':
      return 'video/quicktime'
    case 'webm':
      return 'video/webm'
    default:
      return 'application/octet-stream'
  }
}

// ---------- Estados ----------
export const RETURN_STATUS_OPTIONS: { value: ReturnStatus; label: string }[] = [
  { value: 'solicitud_recibida', label: 'Solicitud recibida' },
  { value: 'en_revision', label: 'En revisión' },
  { value: 'informacion_adicional_requerida', label: 'Información adicional requerida' },
  { value: 'aprobada', label: 'Aprobada' },
  { value: 'recogida_pendiente', label: 'Recogida pendiente' },
  { value: 'en_transito', label: 'En tránsito' },
  { value: 'recibida', label: 'Recibida' },
  { value: 'en_inspeccion', label: 'En inspección' },
  { value: 'aceptada', label: 'Aceptada' },
  { value: 'aceptada_y_reembolsada', label: 'Aceptada y reembolsada' },
  { value: 'no_aceptada', label: 'No aceptada' },
  { value: 'reembolso_pendiente', label: 'Reembolso pendiente' },
  { value: 'reembolsada', label: 'Reembolsada' },
  { value: 'rechazada', label: 'Rechazada' },
  { value: 'cerrada', label: 'Cerrada' },
]

export const RETURN_STATUS_VALUES = RETURN_STATUS_OPTIONS.map((o) => o.value)

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = Object.fromEntries(
  RETURN_STATUS_OPTIONS.map((o) => [o.value, o.label])
) as Record<ReturnStatus, string>

export const RETURN_INITIAL_STATUS: ReturnStatus = 'solicitud_recibida'

// "Activa" = ni cerrada ni rechazada (para avisos en Mi Cuenta / ficha de
// cliente).
export const RETURN_ACTIVE_STATUSES: ReturnStatus[] = RETURN_STATUS_VALUES.filter(
  (s) => s !== 'cerrada' && s !== 'rechazada'
)

// ---------- Flujo forward-only ----------
// Espejo EXACTO del trigger prevent_returns_status_regression en Postgres
// (ver 20261010000002_returns_reject_from_review.sql) y del check de la
// Server Action (lib/returns/return_status_rules.ts). Solo avanza; 'cerrada'
// es terminal.
//
// Flujo ACTIVO definitivo (el que ve un admin en devoluciones nuevas):
//   solicitud_recibida → en_revision
//   en_revision → rechazada → cerrada            (la solicitud no procede;
//                                                 sin pedir el envío del paquete)
//   en_revision → en_transito → recibida
//   recibida → (aceptada_y_reembolsada | rechazada) → cerrada
//
// Se ELIMINA 'aprobada' del flujo activo (en_revision pasa directo a
// en_transito). 'aceptada' + 'reembolsada' se unen en 'aceptada_y_reembolsada'.
// 'no_aceptada' se UNIFICA en 'rechazada': un rechazo tras la inspección
// física usa el MISMO estado que un rechazo desde "En revisión" (nunca se
// crea otro estado). 'no_aceptada' sale del flujo activo y queda solo como
// valor válido con "salida" para devoluciones históricas.
export const RETURN_STATUS_TRANSITIONS: Record<ReturnStatus, ReturnStatus[]> = {
  solicitud_recibida: ['en_revision'],
  en_revision: ['en_transito', 'rechazada'],
  en_transito: ['recibida'],
  recibida: ['aceptada_y_reembolsada', 'rechazada'],
  aceptada_y_reembolsada: ['cerrada'],
  rechazada: ['cerrada'],
  cerrada: [],
  // --- Salidas de estados retirados (solo devoluciones históricas) ---
  no_aceptada: ['cerrada'],
  aprobada: ['en_transito', 'cerrada'],
  aceptada: ['aceptada_y_reembolsada', 'reembolsada', 'cerrada'],
  reembolsada: ['cerrada'],
  informacion_adicional_requerida: ['en_transito', 'cerrada'],
  recogida_pendiente: ['en_transito', 'cerrada'],
  en_inspeccion: ['aceptada_y_reembolsada', 'no_aceptada', 'rechazada', 'cerrada'],
  reembolso_pendiente: ['cerrada'],
}

// Estados retirados del flujo activo: no se ofrecen como destino en el
// selector de una devolución nueva y no aparecen en el filtro del Panel
// Admin, pero SIGUEN teniendo etiqueta/badge para poder mostrar
// devoluciones históricas que los tengan.
export const RETURN_RETIRED_STATUSES: ReturnStatus[] = [
  'informacion_adicional_requerida',
  'recogida_pendiente',
  'en_inspeccion',
  'reembolso_pendiente',
  'aprobada',
  'aceptada',
  'reembolsada',
  'no_aceptada',
]

// Opciones de estado para filtros/selectores de devoluciones NUEVAS — la
// lista completa menos los estados retirados (esos solo se ven en el
// detalle de una devolución histórica).
export const RETURN_ACTIVE_STATUS_OPTIONS = RETURN_STATUS_OPTIONS.filter(
  (o) => !RETURN_RETIRED_STATUSES.includes(o.value)
)

// Cambios de estado que disparan un correo AL CLIENTE (nunca a admins). El
// contenido de cada uno vive en copyFor()
// (lib/email/templates/return_status_update_email.ts).
//   - 'en_revision' NO envía correo (requisito: solo se registra en el historial).
//   - 'cerrada' NO envía correo.
//   - 'rechazada' envía el correo de rechazo con el motivo (obligatorio),
//     tanto si el rechazo ocurre desde "En revisión" como tras la inspección.
//   - 'aceptada_y_reembolsada' envía UN solo correo con aceptación + reembolso.
export const RETURN_STATUS_CUSTOMER_EMAIL: ReturnStatus[] = [
  'en_transito',
  'recibida',
  'aceptada_y_reembolsada',
  'rechazada',
]

export function returnStatusSendsCustomerEmail(status: ReturnStatus): boolean {
  return RETURN_STATUS_CUSTOMER_EMAIL.includes(status)
}

// Clases de badge por estado — mismo lenguaje visual que
// ORDER_STATUS_BADGE_CLASSES / PQRSF_STATUS_BADGE_CLASSES.
export const RETURN_STATUS_BADGE_CLASSES: Record<ReturnStatus, string> = {
  solicitud_recibida: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  en_revision: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  informacion_adicional_requerida: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400',
  aprobada: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  recogida_pendiente: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  en_transito: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  recibida: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  en_inspeccion: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  aceptada: 'bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400',
  aceptada_y_reembolsada: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  no_aceptada: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  reembolso_pendiente: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  reembolsada: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  rechazada: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  cerrada: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
}
