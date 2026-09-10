import { describe, expect, it } from 'vitest'
import {
  CONSENT_VERSION,
  parseConsentCookieValue,
  serializeConsentCookieValue,
} from './consent'

describe('serializeConsentCookieValue / parseConsentCookieValue', () => {
  it('serializa con el prefijo de versión actual', () => {
    expect(serializeConsentCookieValue('granted')).toBe(`v${CONSENT_VERSION}:granted`)
    expect(serializeConsentCookieValue('denied')).toBe(`v${CONSENT_VERSION}:denied`)
  })

  it('reconoce el valor "granted" de la versión actual', () => {
    expect(parseConsentCookieValue(serializeConsentCookieValue('granted'))).toBe('granted')
  })

  it('reconoce el valor "denied" de la versión actual', () => {
    expect(parseConsentCookieValue(serializeConsentCookieValue('denied'))).toBe('denied')
  })

  it('cookie ausente (null / undefined / vacío) => unset', () => {
    expect(parseConsentCookieValue(null)).toBe('unset')
    expect(parseConsentCookieValue(undefined)).toBe('unset')
    expect(parseConsentCookieValue('')).toBe('unset')
  })

  it('versión distinta a la actual => unset (se vuelve a pedir el consentimiento)', () => {
    expect(parseConsentCookieValue(`v${CONSENT_VERSION + 1}:granted`)).toBe('unset')
    expect(parseConsentCookieValue('v0:granted')).toBe('unset')
  })

  it('valor corrupto o manipulado => unset (nunca se asume un consentimiento que no consta)', () => {
    expect(parseConsentCookieValue('granted')).toBe('unset')
    expect(parseConsentCookieValue('v1:yes')).toBe('unset')
    expect(parseConsentCookieValue('v1:granted; extra')).toBe('unset')
    expect(parseConsentCookieValue('{"analytics":true}')).toBe('unset')
  })
})
