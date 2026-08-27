import { describe, expect, it } from 'vitest'
import {
  CUSTOMER_FILTER_KEYS,
  IMPLEMENTED_CUSTOMER_FILTER_KEYS,
  PENDING_CUSTOMER_FILTER_KEYS,
  normalizeCustomerFilters,
  parseCustomerFilters,
  serializeCustomerFilters,
  SHOW_ALL_FILTER_KEY,
} from './customer_filters'

describe('customer_filters', () => {
  it('"Mostrar Todos" es el último checkbox de la lista', () => {
    expect(CUSTOMER_FILTER_KEYS.at(-1)).toBe('show_all')
    expect(SHOW_ALL_FILTER_KEY).toBe('show_all')
  })

  it('ya no queda ninguna categoría sin implementar', () => {
    expect(PENDING_CUSTOMER_FILTER_KEYS).toEqual([])
    expect([...IMPLEMENTED_CUSTOMER_FILTER_KEYS].sort()).toEqual([...CUSTOMER_FILTER_KEYS].sort())
  })

  describe('normalizeCustomerFilters (invariante de show_all)', () => {
    it('show_all solo -> se conserva', () => {
      expect(normalizeCustomerFilters(['show_all'])).toEqual(['show_all'])
    })

    it('show_all + cualquier otra -> gana show_all, las demás se descartan', () => {
      expect(normalizeCustomerFilters(['authenticated', 'show_all', 'admins'])).toEqual(['show_all'])
    })

    it('sin show_all -> devuelve las categorías en orden canónico, sin duplicados', () => {
      expect(normalizeCustomerFilters(['newsletter', 'authenticated', 'newsletter'])).toEqual([
        'authenticated',
        'newsletter',
      ])
    })

    it('lista vacía -> vacía (la validación de "mínimo 1" vive en el formulario)', () => {
      expect(normalizeCustomerFilters([])).toEqual([])
    })
  })

  it('parseCustomerFilters aplica la invariante desde la URL', () => {
    expect(parseCustomerFilters('authenticated,show_all')).toEqual(['show_all'])
    expect(parseCustomerFilters('admins,newsletter')).toEqual(['newsletter', 'admins'])
    expect(parseCustomerFilters('basura,authenticated')).toEqual(['authenticated'])
    expect(parseCustomerFilters(null)).toEqual([])
  })

  it('serializeCustomerFilters produce una query string estable y normalizada', () => {
    expect(serializeCustomerFilters(['newsletter', 'authenticated'])).toBe('authenticated,newsletter')
    expect(serializeCustomerFilters(['authenticated', 'show_all'])).toBe('show_all')
  })
})
