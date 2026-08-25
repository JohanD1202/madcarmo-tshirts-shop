import { describe, expect, it } from 'vitest'
import { validateCheckoutBuyerInfo, validateCheckoutShipping } from './checkout_validation'
import type { CheckoutBuyerInfo } from '@/types/checkout'

// Sin test file hasta ahora pese a ser la validación central del checkout
// (comprador + destinatario) — cubierta antes solo indirectamente vía
// checkout_order.test.ts (un único caso "formulario inválido"). Acá se
// prueban las reglas campo por campo, especialmente el requisito reciente
// "documento del destinatario obligatorio" (antes opcional). No se
// reprueban los 5 tipos de documento uno por uno — eso ya lo cubre
// lib/utils/document_validation.test.ts — solo que checkout_validation.ts
// efectivamente delega ahí.
function makeBuyerInfo(overrides: Partial<CheckoutBuyerInfo> = {}): CheckoutBuyerInfo {
  return {
    customer: {
      firstName: 'Ana',
      secondName: '',
      lastName: 'Gómez',
      secondLastName: '',
      email: 'ana@example.com',
      phone: '3001234567',
      documentType: 'CC',
      documentNumber: '123456789',
    },
    shippingAddress: {
      department: 'Antioquia',
      city: 'Medellín',
      address: 'Calle falsa 123',
      neighborhood: 'El Poblado',
      complement: '',
      phone: '3001234567',
    },
    recipient: { name: 'Ana Gómez', editedManually: false, documentType: 'CC', documentNumber: '123456789' },
    notes: '',
    ageConfirmed: true,
    habeasDataAccepted: true,
    saveAddressForFuture: false,
    ...overrides,
  }
}

describe('validateCheckoutBuyerInfo', () => {
  it('datos válidos -> sin errores', () => {
    expect(validateCheckoutBuyerInfo(makeBuyerInfo())).toEqual({})
  })

  it('nombre con dígitos -> inválido', () => {
    const data = makeBuyerInfo()
    data.customer.firstName = 'Ana1'
    expect(validateCheckoutBuyerInfo(data)).toHaveProperty('firstName')
  })

  it('segundo nombre vacío es válido (opcional)', () => {
    const data = makeBuyerInfo()
    data.customer.secondName = ''
    expect(validateCheckoutBuyerInfo(data)).toEqual({})
  })

  it('correo sin arroba -> inválido', () => {
    const data = makeBuyerInfo()
    data.customer.email = 'ana-arroba-example.com'
    expect(validateCheckoutBuyerInfo(data)).toHaveProperty('email')
  })

  it('teléfono con menos de 7 dígitos -> inválido', () => {
    const data = makeBuyerInfo()
    data.customer.phone = '12345'
    expect(validateCheckoutBuyerInfo(data)).toHaveProperty('phone')
  })

  it('tipo de documento vacío -> requiere selección', () => {
    const data = makeBuyerInfo()
    data.customer.documentType = ''
    expect(validateCheckoutBuyerInfo(data).documentType).toBe('Selecciona un tipo de documento')
  })

  it('número de documento vacío -> mensaje "requerido" (distinto de "formato inválido")', () => {
    const data = makeBuyerInfo()
    data.customer.documentNumber = ''
    expect(validateCheckoutBuyerInfo(data).documentNumber).toBe('El número de documento es requerido')
  })

  it('número de documento con formato inválido para el tipo seleccionado (CC con letras) -> inválido', () => {
    const data = makeBuyerInfo()
    data.customer.documentNumber = 'ABC123'
    expect(validateCheckoutBuyerInfo(data).documentNumber).toBe('Ingresa un número de documento válido para el tipo seleccionado')
  })

  it('NIT con dígito de verificación (guion) -> válido (confirma que checkout_validation delega en document_validation por tipo)', () => {
    const data = makeBuyerInfo()
    data.customer.documentType = 'NIT'
    data.customer.documentNumber = '900123456-7'
    expect(validateCheckoutBuyerInfo(data)).toEqual({})
  })

  it('mayoría de edad no confirmada -> bloquea', () => {
    const data = makeBuyerInfo({ ageConfirmed: false })
    expect(validateCheckoutBuyerInfo(data)).toHaveProperty('ageConfirmed')
  })

  it('Política de Tratamiento de Datos no aceptada -> bloquea', () => {
    const data = makeBuyerInfo({ habeasDataAccepted: false })
    expect(validateCheckoutBuyerInfo(data)).toHaveProperty('habeasDataAccepted')
  })
})

describe('validateCheckoutShipping', () => {
  it('datos válidos -> sin errores', () => {
    expect(validateCheckoutShipping(makeBuyerInfo())).toEqual({})
  })

  it('nombre de destinatario inválido -> error', () => {
    const data = makeBuyerInfo()
    data.recipient.name = '123'
    expect(validateCheckoutShipping(data)).toHaveProperty('recipientName')
  })

  // Regresión: el documento del destinatario pasó de opcional a
  // obligatorio (antes: "documentNumber && !regex.test(...)", solo se
  // validaba el formato SI el usuario lo llenaba). Confirma que un tipo
  // vacío o un número vacío ahora sí bloquean, no solo un formato inválido.
  it('tipo de documento del destinatario vacío -> ahora es obligatorio (antes era opcional)', () => {
    const data = makeBuyerInfo()
    data.recipient.documentType = ''
    expect(validateCheckoutShipping(data).recipientDocumentType).toBe('Selecciona un tipo de documento')
  })

  it('número de documento del destinatario vacío -> ahora es obligatorio (antes era opcional)', () => {
    const data = makeBuyerInfo()
    data.recipient.documentNumber = ''
    expect(validateCheckoutShipping(data).recipientDocumentNumber).toBe('El número de documento del destinatario es requerido')
  })

  it('número de documento del destinatario con formato inválido para el tipo -> error', () => {
    const data = makeBuyerInfo()
    data.recipient.documentNumber = 'ABC123'
    expect(validateCheckoutShipping(data).recipientDocumentNumber).toBe('Ingresa un número de documento válido para el tipo seleccionado')
  })

  it('teléfono de envío con menos de 7 dígitos -> inválido', () => {
    const data = makeBuyerInfo()
    data.shippingAddress.phone = '123'
    expect(validateCheckoutShipping(data)).toHaveProperty('shippingPhone')
  })

  it.each(['department', 'city', 'address', 'neighborhood'] as const)(
    '%s vacío -> requerido',
    (field) => {
      const data = makeBuyerInfo()
      data.shippingAddress[field] = ''
      expect(Object.keys(validateCheckoutShipping(data))).toContain(field)
    }
  )
})
