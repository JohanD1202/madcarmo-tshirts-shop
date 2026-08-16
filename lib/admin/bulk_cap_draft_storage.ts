import type { DraftCapCard } from '@/components/admin/BulkCapCard'

export const BULK_CAP_DRAFT_STORAGE_KEY = 'madcarmo:admin:bulk_cap_draft'

export type BulkCapDraft = {
  cards: DraftCapCard[]
}

function isValidDraft(value: unknown): value is BulkCapDraft {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Record<string, unknown>
  return Array.isArray(draft.cards)
}

// Borrador de "Carga Masiva de Gorras" (BulkCapForm) — mismo patrón
// load/save que bulk_tshirt_draft_storage.ts. Sin `config` global (a
// diferencia del borrador de camisetas): cada tarjeta ya guarda su propio
// precio/género directamente (ver comentario en BulkCapForm.tsx).
export function loadBulkCapDraft(): BulkCapDraft | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(BULK_CAP_DRAFT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    return isValidDraft(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveBulkCapDraft(draft: BulkCapDraft): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(BULK_CAP_DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // localStorage no disponible — el formulario sigue funcionando en memoria durante la sesión.
  }
}

export function clearBulkCapDraft(): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.removeItem(BULK_CAP_DRAFT_STORAGE_KEY)
  } catch {
    // ver saveBulkCapDraft.
  }
}
