import { describe, expect, it } from 'vitest'
import { sanitizeIlikeSearchTerm, quoteOrFilterValue } from './search_filter'

// SEGURIDAD (Fase 2 · M3): estas pruebas fijan que ningún carácter con
// significado estructural en la mini-DSL de PostgREST `.or(...)` sobreviva
// al saneo, para que un término de búsqueda no pueda romper el filtro
// (inyección de filtro).

describe('sanitizeIlikeSearchTerm', () => {
  it('conserva letras (con acentos y ñ), dígitos, espacios y guion', () => {
    expect(sanitizeIlikeSearchTerm('Camiseta Oversize Ñandú 2')).toBe('Camiseta Oversize Ñandú 2')
    expect(sanitizeIlikeSearchTerm('MDC-0042')).toBe('MDC-0042')
  })

  it('elimina TODO carácter estructural / comodín', () => {
    for (const ch of ['%', '_', ',', '(', ')', '.', "'", '"', '\\', '&', '|', ':', '*', ';', '#', '=', '<', '>', '{', '}', '[', ']']) {
      const out = sanitizeIlikeSearchTerm(`abc${ch}def`)
      expect(out).not.toContain(ch)
      // No debe quedar pegado de forma que altere el patrón: separa con espacio.
      expect(out).toBe('abc def')
    }
  })

  it('payloads de inyección de filtro PostgREST quedan inertes', () => {
    const payloads = [
      'x),is_visible.eq.false,(y',
      'a,or(id.not.is.null)',
      '%")%20or%20(1=1)--',
      '") ) , price . gte . 0 , ( (',
      'foo\\,bar',
      'name.ilike.%25admin%25',
    ]
    for (const p of payloads) {
      const out = sanitizeIlikeSearchTerm(p)
      // Solo letras/dígitos/espacios/guion; ninguna coma, paréntesis, punto ni %.
      expect(out).toMatch(/^[\p{L}\p{N} -]*$/u)
    }
  })

  it('colapsa espacios, recorta y aplica maxLength', () => {
    expect(sanitizeIlikeSearchTerm('  a   b  ')).toBe('a b')
    expect(sanitizeIlikeSearchTerm('a'.repeat(200)).length).toBe(80)
    expect(sanitizeIlikeSearchTerm('a'.repeat(200), 10).length).toBe(10)
  })

  it('null / undefined / solo-símbolos -> cadena vacía (el llamador omite el filtro)', () => {
    expect(sanitizeIlikeSearchTerm(null)).toBe('')
    expect(sanitizeIlikeSearchTerm(undefined)).toBe('')
    expect(sanitizeIlikeSearchTerm('(),.%_"\\')).toBe('')
  })
})

describe('quoteOrFilterValue', () => {
  it('envuelve en comillas dobles y quita " y \\', () => {
    expect(quoteOrFilterValue('ana@x.com')).toBe('"ana@x.com"')
    expect(quoteOrFilterValue('a"b\\c')).toBe('"abc"')
    expect(quoteOrFilterValue('x,y)z(')).toBe('"x,y)z("') // los reservados quedan DENTRO de las comillas -> literales
  })
})
