import type { DraftTshirtCard } from '@/components/admin/BulkTshirtCard'
import type { BulkGlobalConfig } from '@/components/admin/BulkGlobalConfigForm'

export const BULK_TSHIRT_DRAFT_STORAGE_KEY = 'madcarmo:admin:bulk_tshirt_draft'

export type BulkTshirtDraft = {
  cards: DraftTshirtCard[]
  config: BulkGlobalConfig
}

function isValidDraft(value: unknown): value is BulkTshirtDraft {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Record<string, unknown>
  return Array.isArray(draft.cards) && typeof draft.config === 'object' && draft.config !== null
}

// Borrador de "Carga Masiva" (BulkTshirtForm): sobrevive a un F5 mientras el
// admin todavía no confirma el lote — mismo patrón load/save con try/catch
// que cart_storage.ts/checkout_storage.ts, para no romper el formulario si
// localStorage no está disponible (modo privado, cuota excedida, etc).
export function loadBulkTshirtDraft(): BulkTshirtDraft | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(BULK_TSHIRT_DRAFT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    return isValidDraft(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveBulkTshirtDraft(draft: BulkTshirtDraft): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(BULK_TSHIRT_DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // localStorage no disponible — el formulario sigue funcionando en memoria durante la sesión.
  }
}

export function clearBulkTshirtDraft(): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.removeItem(BULK_TSHIRT_DRAFT_STORAGE_KEY)
  } catch {
    // ver saveBulkTshirtDraft.
  }
}
