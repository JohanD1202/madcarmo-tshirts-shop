import { describe, expect, it } from 'vitest'
import { validatePqrsfInput, hasPqrsfErrors, type PqrsfFormInput } from './pqrsf_validation'

// Base válida — cada test la clona y rompe UN campo.
const VALID: PqrsfFormInput = {
  fullName: 'Juan David Pérez',
  documentType: 'CC',
  documentNumber: '1020304050',
  email: 'juan@example.com',
  phone: '3001234567',
  caseType: 'reclamo',
  reason: 'Pedido incompleto',
  subject: 'Falta un producto de mi pedido',
  details: 'Pedí dos camisetas y solo llegó una en el paquete.',
  acceptedTerms: true,
}

describe('validatePqrsfInput', () => {
  it('un formulario completo y correcto no tiene errores', () => {
    const errors = validatePqrsfInput(VALID)
    expect(hasPqrsfErrors(errors)).toBe(false)
  })

  it('exige nombre', () => {
    expect(validatePqrsfInput({ ...VALID, fullName: '' }).fullName).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, fullName: ' a ' }).fullName).toBeDefined()
  })

  it('exige número de documento y lo valida según el tipo', () => {
    expect(validatePqrsfInput({ ...VALID, documentNumber: '' }).documentNumber).toBeDefined()
    // CC solo dígitos
    expect(validatePqrsfInput({ ...VALID, documentNumber: 'ABC123' }).documentNumber).toBeDefined()
    // TI (tipo nuevo del formulario de contacto) acepta numérico
    expect(validatePqrsfInput({ ...VALID, documentType: 'TI', documentNumber: '1000123456' }).documentNumber).toBeUndefined()
  })

  it('rechaza un tipo de documento fuera del catálogo', () => {
    expect(validatePqrsfInput({ ...VALID, documentType: 'XX' }).documentType).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, documentType: '' }).documentType).toBeDefined()
  })

  it('rechaza email inválido', () => {
    expect(validatePqrsfInput({ ...VALID, email: 'no-es-un-email' }).email).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, email: '' }).email).toBeDefined()
  })

  it('rechaza teléfono inválido', () => {
    expect(validatePqrsfInput({ ...VALID, phone: '123' }).phone).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, phone: 'abcdefg' }).phone).toBeDefined()
  })

  it('rechaza un tipo de caso inexistente (no acepta el viejo "PQRSDF")', () => {
    expect(validatePqrsfInput({ ...VALID, caseType: 'PQRSDF' }).caseType).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, caseType: '' }).caseType).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, caseType: 'inventado' }).caseType).toBeDefined()
  })

  it('acepta los 5 tipos de caso válidos', () => {
    for (const caseType of ['peticion', 'queja', 'reclamo', 'sugerencia', 'felicitacion']) {
      expect(validatePqrsfInput({ ...VALID, caseType }).caseType).toBeUndefined()
    }
  })

  it('rechaza un motivo que no está en la lista', () => {
    expect(validatePqrsfInput({ ...VALID, reason: 'Motivo inventado' }).reason).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, reason: '' }).reason).toBeDefined()
  })

  it('exige asunto y detalles con longitud mínima', () => {
    expect(validatePqrsfInput({ ...VALID, subject: 'a' }).subject).toBeDefined()
    expect(validatePqrsfInput({ ...VALID, details: 'corto' }).details).toBeDefined()
  })

  it('exige aceptar los términos / tratamiento de datos', () => {
    const errors = validatePqrsfInput({ ...VALID, acceptedTerms: false })
    expect(errors.acceptedTerms).toBeDefined()
    expect(hasPqrsfErrors(errors)).toBe(true)
  })
})
