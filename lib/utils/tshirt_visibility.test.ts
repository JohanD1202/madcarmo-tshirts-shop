import { describe, expect, it } from 'vitest'
import { resolveBulkVisibilityAction } from './tshirt_visibility'

describe('resolveBulkVisibilityAction', () => {
  it('devuelve "hide" cuando todas las seleccionadas están activas', () => {
    expect(resolveBulkVisibilityAction([{ is_visible: true }, { is_visible: true }])).toBe('hide')
  })

  it('devuelve "show" cuando todas las seleccionadas están inactivas', () => {
    expect(resolveBulkVisibilityAction([{ is_visible: false }, { is_visible: false }])).toBe('show')
  })

  it('devuelve null cuando hay una mezcla de activas e inactivas', () => {
    expect(resolveBulkVisibilityAction([{ is_visible: true }, { is_visible: false }])).toBe(null)
  })

  it('devuelve null cuando no hay ninguna camiseta seleccionada', () => {
    expect(resolveBulkVisibilityAction([])).toBe(null)
  })

  it('devuelve "hide" para una única camiseta activa seleccionada', () => {
    expect(resolveBulkVisibilityAction([{ is_visible: true }])).toBe('hide')
  })
})
