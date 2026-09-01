import { DOCUMENT_TYPE_OPTIONS } from '@/lib/checkout/checkout_constants'
import type { PqrsfCaseType, PqrsfStatus } from '@/types/database'

// ============================================================
// Catálogos del sistema PQRSF (formulario /contacto + Panel Admin)
// ============================================================
// Única fuente de verdad de las opciones y etiquetas. Los VALORES
// almacenados (slugs de case_type, valores de status) coinciden con los
// CHECK de public.pqrsf (ver 20261007000000_pqrsf_system.sql) — si cambian
// acá, deben cambiar allá con una nueva migración.

// ---------- Tipo de Caso (FASE 2) ----------
// Reemplaza la antigua opción única "PQRSDF". Se guarda el slug; la
// etiqueta con tilde es solo para mostrar.
export const PQRSF_CASE_TYPE_OPTIONS: { value: PqrsfCaseType; label: string }[] = [
  { value: 'peticion', label: 'Petición' },
  { value: 'queja', label: 'Queja' },
  { value: 'reclamo', label: 'Reclamo' },
  { value: 'sugerencia', label: 'Sugerencia' },
  { value: 'felicitacion', label: 'Felicitación' },
]

export const PQRSF_CASE_TYPE_VALUES = PQRSF_CASE_TYPE_OPTIONS.map((o) => o.value)

export const PQRSF_CASE_TYPE_LABELS: Record<PqrsfCaseType, string> = Object.fromEntries(
  PQRSF_CASE_TYPE_OPTIONS.map((o) => [o.value, o.label])
) as Record<PqrsfCaseType, string>

// ---------- Motivo ----------
// Textos EXACTOS definidos por el negocio, en este orden. Se guardan tal
// cual (columna `reason`, sin CHECK — ver comentario en la migración).
export const PQRSF_REASON_OPTIONS: string[] = [
  'Cambio de dirección',
  'Cambio de talla',
  'Cambio de color',
  'Garantía/Calidad',
  'Retracto compra',
  'Pedido incompleto',
  'Recibí producto equivocado',
  'Guía no localizada',
  'Descuento no aplicado',
  'Quiero cancelar mi pedido',
  'No compré y me llegó un pedido',
  'Habeas data - eliminar datos cliente',
  'Atención al Usuario - Amabilidad y Respeto',
  'Atención al Usuario - Desconocimiento información',
  'Otro',
]

// ---------- Tipo de Documento ----------
// Reutiliza el catálogo del checkout (profiles.document_type /
// orders.recipient_document_type) y le añade TI — Tarjeta de identidad,
// aplicable en PQRSF pero no en una compra. `pqrsf.document_type` sí lo
// contempla en su CHECK.
export const PQRSF_DOCUMENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  DOCUMENT_TYPE_OPTIONS[0], // CC — Cédula de ciudadanía
  { value: 'TI', label: 'Tarjeta de identidad' },
  ...DOCUMENT_TYPE_OPTIONS.slice(1), // CE, NIT, PPT, PA (Pasaporte)
]

export const PQRSF_DOCUMENT_TYPE_VALUES = PQRSF_DOCUMENT_TYPE_OPTIONS.map((o) => o.value)

// ---------- Estados (FASE 2) ----------
// 4 estados, en orden del ciclo de vida. El antiguo 'en_gestion' se retiró
// (migración 20261008000000). Se mantiene el casing de etiquetas ya usado en
// el resto del panel ("En revisión", etc.).
export const PQRSF_STATUS_OPTIONS: { value: PqrsfStatus; label: string }[] = [
  { value: 'recibida', label: 'Recibida' },
  { value: 'en_revision', label: 'En revisión' },
  { value: 'respondida', label: 'Respondida' },
  { value: 'cerrada', label: 'Cerrada' },
]

export const PQRSF_STATUS_VALUES = PQRSF_STATUS_OPTIONS.map((o) => o.value)

export const PQRSF_STATUS_LABELS: Record<PqrsfStatus, string> = Object.fromEntries(
  PQRSF_STATUS_OPTIONS.map((o) => [o.value, o.label])
) as Record<PqrsfStatus, string>

export const PQRSF_INITIAL_STATUS: PqrsfStatus = 'recibida'

// "Activa" = todavía NO cerrada (FASE 11 — sección de Clientes).
export const PQRSF_ACTIVE_STATUSES: PqrsfStatus[] = PQRSF_STATUS_VALUES.filter((s) => s !== 'cerrada')

// ---------- Flujo de estados (FASE 3) ----------
// Única fuente de verdad de qué transición MANUAL (vía <select>) es válida.
// Reutilizada por el <select> del detalle admin (PqrsfStatusManager), por la
// validación de servidor (lib/pqrsf/pqrsf_status_rules.ts / updatePqrsfStatus)
// y espejada parcialmente por el trigger pqrsf_prevent_status_regression.
//
// IMPORTANTE: 'en_revision' NO tiene transición manual. El paso
// En revisión -> Respondida ocurre EXCLUSIVAMENTE al redactar y enviar la
// respuesta al cliente ("Responder solicitud" -> RPC respond_pqrsf, que
// además exige respuesta no vacía). Así no se puede llegar a "Respondida"
// moviendo el selector a mano. 'cerrada' es terminal.
export const PQRSF_STATUS_TRANSITIONS: Record<PqrsfStatus, PqrsfStatus[]> = {
  recibida: ['en_revision'],
  en_revision: [],
  respondida: ['cerrada'],
  cerrada: [],
}

// Clases de badge por estado — mismo lenguaje visual que
// ORDER_STATUS_BADGE_CLASSES (lib/constants/order_status.ts).
export const PQRSF_STATUS_BADGE_CLASSES: Record<PqrsfStatus, string> = {
  recibida: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  en_revision: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  respondida: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  cerrada: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
}
