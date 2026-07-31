import type { BulkEditDraft } from '@/components/admin/BulkEditCard'
import type { DraftTshirtOverrides } from '@/components/admin/TshirtFieldOverridesPanel'
import type { BulkEditGlobalConfig } from '@/components/admin/BulkEditGlobalConfigForm'

export const BULK_EDIT_DRAFT_STORAGE_KEY = 'madcarmo:admin:bulk_edit_draft'

export type BulkEditDraftState = {
  // ids de las camisetas seleccionadas (ordenados y unidos por coma) al
  // momento de guardar el borrador — si el admin recarga con un ?ids= de un
  // lote distinto, el borrador guardado no aplica y se ignora (ver
  // loadBulkEditDraft, comparado en BulkEditForm).
  idsKey: string
  drafts: Record<string, BulkEditDraft>
  overridesByTshirtId: Record<string, DraftTshirtOverrides>
  globalConfig: BulkEditGlobalConfig
}

function isValidDraftState(value: unknown): value is BulkEditDraftState {
  if (typeof value !== 'object' || value === null) return false
  const state = value as Record<string, unknown>

  return (
    typeof state.idsKey === 'string' &&
    typeof state.drafts === 'object' && state.drafts !== null &&
    typeof state.overridesByTshirtId === 'object' && state.overridesByTshirtId !== null &&
    typeof state.globalConfig === 'object' && state.globalConfig !== null
  )
}

// Borrador de "Edición Masiva" (BulkEditForm): mismo patrón load/save que
// bulk_tshirt_draft_storage.ts (Carga Masiva) y cart_storage.ts/
// checkout_storage.ts.
export function loadBulkEditDraft(): BulkEditDraftState | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(BULK_EDIT_DRAFT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    return isValidDraftState(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveBulkEditDraft(state: BulkEditDraftState): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(BULK_EDIT_DRAFT_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage no disponible — el formulario sigue funcionando en memoria durante la sesión.
  }
}

export function clearBulkEditDraft(): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.removeItem(BULK_EDIT_DRAFT_STORAGE_KEY)
  } catch {
    // ver saveBulkEditDraft.
  }
}
