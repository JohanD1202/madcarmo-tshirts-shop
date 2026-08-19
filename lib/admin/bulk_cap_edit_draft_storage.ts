import type { BulkEditCapDraft } from '@/components/admin/BulkEditCapCard'
import type { DraftCapOverrides } from '@/components/admin/CapFieldOverridesPanel'
import type { BulkCapEditGlobalConfig } from '@/components/admin/BulkCapEditGlobalConfigForm'

export const BULK_CAP_EDIT_DRAFT_STORAGE_KEY = 'madcarmo:admin:bulk_cap_edit_draft'

export type BulkCapEditDraftState = {
  // ids de las gorras seleccionadas (ordenados y unidos por coma) al momento
  // de guardar el borrador — mismo criterio que BulkEditDraftState.idsKey.
  idsKey: string
  drafts: Record<string, BulkEditCapDraft>
  overridesByCapId: Record<string, DraftCapOverrides>
  globalConfig: BulkCapEditGlobalConfig
}

function isValidDraftState(value: unknown): value is BulkCapEditDraftState {
  if (typeof value !== 'object' || value === null) return false
  const state = value as Record<string, unknown>

  return (
    typeof state.idsKey === 'string' &&
    typeof state.drafts === 'object' && state.drafts !== null &&
    typeof state.overridesByCapId === 'object' && state.overridesByCapId !== null &&
    typeof state.globalConfig === 'object' && state.globalConfig !== null
  )
}

// Borrador de "Edición Masiva de Gorras" (BulkEditCapForm) — mismo patrón
// load/save que bulk_edit_draft_storage.ts, incluyendo overrides por gorra y
// la configuración global opt-in.
export function loadBulkCapEditDraft(): BulkCapEditDraftState | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(BULK_CAP_EDIT_DRAFT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    return isValidDraftState(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveBulkCapEditDraft(state: BulkCapEditDraftState): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(BULK_CAP_EDIT_DRAFT_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage no disponible — el formulario sigue funcionando en memoria durante la sesión.
  }
}

export function clearBulkCapEditDraft(): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.removeItem(BULK_CAP_EDIT_DRAFT_STORAGE_KEY)
  } catch {
    // ver saveBulkCapEditDraft.
  }
}
