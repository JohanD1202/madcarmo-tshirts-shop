import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearPqrsfLookupDoc,
  readPqrsfLookupDoc,
  stashPqrsfLookupDoc,
} from './pqrsf_lookup_storage'

// El traspaso form (/contacto) -> página independiente (/contacto/pqrsf/[radicado])
// del número de identificación va por sessionStorage (nunca por la URL: es un
// dato personal). Estos tests cubren ese "handoff" con un sessionStorage
// simulado.

class MemoryStorage {
  private store = new Map<string, string>()
  getItem(k: string) {
    return this.store.has(k) ? (this.store.get(k) as string) : null
  }
  setItem(k: string, v: string) {
    this.store.set(k, String(v))
  }
  removeItem(k: string) {
    this.store.delete(k)
  }
  clear() {
    this.store.clear()
  }
  key() {
    return null
  }
  get length() {
    return this.store.size
  }
}

beforeEach(() => {
  vi.stubGlobal('window', { sessionStorage: new MemoryStorage() })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('pqrsf_lookup_storage', () => {
  it('devuelve el número de identificación guardado para el mismo radicado', () => {
    stashPqrsfLookupDoc('PQRSF-MDC-0001', '1020304050')
    expect(readPqrsfLookupDoc('PQRSF-MDC-0001')).toBe('1020304050')
  })

  it('NO devuelve el dato si el radicado no coincide', () => {
    stashPqrsfLookupDoc('PQRSF-MDC-0001', '1020304050')
    expect(readPqrsfLookupDoc('PQRSF-MDC-0002')).toBeNull()
  })

  it('devuelve null si no hay nada guardado (URL directa)', () => {
    expect(readPqrsfLookupDoc('PQRSF-MDC-0001')).toBeNull()
  })

  it('clearPqrsfLookupDoc elimina el dato', () => {
    stashPqrsfLookupDoc('PQRSF-MDC-0001', '1020304050')
    clearPqrsfLookupDoc()
    expect(readPqrsfLookupDoc('PQRSF-MDC-0001')).toBeNull()
  })

  it('no lanza si sessionStorage no está disponible', () => {
    vi.stubGlobal('window', undefined)
    expect(() => stashPqrsfLookupDoc('PQRSF-MDC-0001', '1')).not.toThrow()
    expect(readPqrsfLookupDoc('PQRSF-MDC-0001')).toBeNull()
    expect(() => clearPqrsfLookupDoc()).not.toThrow()
  })

  it('tolera contenido corrupto en sessionStorage', () => {
    ;(window.sessionStorage as unknown as MemoryStorage).setItem('pqrsf-lookup', '{no es json')
    expect(readPqrsfLookupDoc('PQRSF-MDC-0001')).toBeNull()
  })
})
