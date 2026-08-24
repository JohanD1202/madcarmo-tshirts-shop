import { describe, expect, it } from 'vitest'
import { isValidDocumentType, isValidDocumentNumber } from './document_validation'

// Única fuente de verdad de validación de documentos, reutilizada por
// Checkout (comprador Y destinatario, ver checkout_validation.ts) y Datos
// Personales (ver account_actions.ts) — cubrir acá los 5 tipos cubre a
// ambos, sin necesitar tests separados por llamador.
describe('isValidDocumentType', () => {
  it('acepta los 5 tipos contemplados', () => {
    for (const type of ['CC', 'CE', 'NIT', 'PPT', 'PA']) {
      expect(isValidDocumentType(type)).toBe(true)
    }
  })

  it('rechaza vacío o cualquier otro valor', () => {
    expect(isValidDocumentType('')).toBe(false)
    expect(isValidDocumentType('DNI')).toBe(false)
  })
})

describe('isValidDocumentNumber', () => {
  it('CC/CE: solo dígitos, nunca letras ni guiones', () => {
    expect(isValidDocumentNumber('CC', '1020304050')).toBe(true)
    expect(isValidDocumentNumber('CC', '1020-30')).toBe(false)
    expect(isValidDocumentNumber('CC', 'ABC12345')).toBe(false)
    expect(isValidDocumentNumber('CE', '654321')).toBe(true)
    expect(isValidDocumentNumber('CE', '65432A')).toBe(false)
  })

  it('NIT: dígitos, con dígito de verificación opcional separado por guion', () => {
    expect(isValidDocumentNumber('NIT', '900123456')).toBe(true)
    expect(isValidDocumentNumber('NIT', '900123456-7')).toBe(true)
    expect(isValidDocumentNumber('NIT', '900123456-')).toBe(false)
    expect(isValidDocumentNumber('NIT', '900-123-456')).toBe(false)
  })

  it('PPT/Pasaporte: alfanumérico (sin un único formato numérico conocido)', () => {
    expect(isValidDocumentNumber('PPT', 'PPT1234567')).toBe(true)
    expect(isValidDocumentNumber('PA', 'AB123456')).toBe(true)
    expect(isValidDocumentNumber('PA', '123456')).toBe(true)
  })

  it('ningún tipo acepta espacios embebidos', () => {
    expect(isValidDocumentNumber('CC', '1020 304050')).toBe(false)
    expect(isValidDocumentNumber('PA', 'AB 123456')).toBe(false)
  })

  it('recorta espacios al inicio/fin antes de validar', () => {
    expect(isValidDocumentNumber('CC', '  1020304050  ')).toBe(true)
  })

  it('fuera de rango (muy corto o muy largo) se rechaza', () => {
    expect(isValidDocumentNumber('CC', '123')).toBe(false)
    expect(isValidDocumentNumber('CC', '1234567890123456')).toBe(false)
  })

  it('tipo vacío o desconocido invalida cualquier número', () => {
    expect(isValidDocumentNumber('', '1020304050')).toBe(false)
    expect(isValidDocumentNumber('DNI', '1020304050')).toBe(false)
  })
})
