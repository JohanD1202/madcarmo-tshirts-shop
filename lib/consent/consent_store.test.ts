import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetConsentStoreForTests,
  closeConsentPreferences,
  getConsentPreferencesOpenSnapshot,
  getConsentSnapshot,
  hasAnalyticsConsent,
  openConsentPreferences,
  setConsent,
  subscribeConsent,
  subscribeConsentPreferences,
} from './consent_store'
import { CONSENT_COOKIE_NAME, serializeConsentCookieValue } from '@/lib/constants/consent'

class MemoryStorage {
  store = new Map<string, string>()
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

let cookieJar: string
let localStorageMock: MemoryStorage
let gtag: ReturnType<typeof vi.fn>

beforeEach(() => {
  cookieJar = ''
  localStorageMock = new MemoryStorage()
  gtag = vi.fn()

  vi.stubGlobal('document', {
    get cookie() {
      return cookieJar
    },
    set cookie(value: string) {
      // Simplificación: cada asignación reemplaza el "jar" (suficiente para
      // estos tests, que solo guardan una cookie).
      cookieJar = value
    },
  })
  vi.stubGlobal('location', { protocol: 'https:' })
  vi.stubGlobal('window', { localStorage: localStorageMock, gtag })

  __resetConsentStoreForTests('unset')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('estado inicial', () => {
  it('sin decisión previa: snapshot = "unset" y no hay consentimiento de analítica', () => {
    expect(getConsentSnapshot()).toBe('unset')
    expect(hasAnalyticsConsent()).toBe(false)
  })

  it('el aviso de preferencias arranca cerrado', () => {
    expect(getConsentPreferencesOpenSnapshot()).toBe(false)
  })
})

describe('setConsent', () => {
  it('aceptar: estado "granted", hasAnalyticsConsent() true y Consent Mode update analytics_storage=granted', () => {
    setConsent('granted')

    expect(getConsentSnapshot()).toBe('granted')
    expect(hasAnalyticsConsent()).toBe(true)
    expect(gtag).toHaveBeenCalledWith('consent', 'update', { analytics_storage: 'granted' })
  })

  it('rechazar: estado "denied", hasAnalyticsConsent() false y Consent Mode update analytics_storage=denied', () => {
    setConsent('denied')

    expect(getConsentSnapshot()).toBe('denied')
    expect(hasAnalyticsConsent()).toBe(false)
    expect(gtag).toHaveBeenCalledWith('consent', 'update', { analytics_storage: 'denied' })
  })

  it('NUNCA concede permisos publicitarios: el update solo toca analytics_storage', () => {
    setConsent('granted')

    const updateCall = gtag.mock.calls.find((c) => c[0] === 'consent' && c[1] === 'update')
    expect(updateCall?.[2]).toEqual({ analytics_storage: 'granted' })
    expect(updateCall?.[2]).not.toHaveProperty('ad_storage')
    expect(updateCall?.[2]).not.toHaveProperty('ad_user_data')
    expect(updateCall?.[2]).not.toHaveProperty('ad_personalization')
  })

  it('persiste la decisión en la cookie propia y en el espejo de localStorage', () => {
    setConsent('granted')

    expect(cookieJar).toContain(`${CONSENT_COOKIE_NAME}=`)
    expect(cookieJar).toContain(encodeURIComponent(serializeConsentCookieValue('granted')))
    expect(cookieJar).toContain('path=/')
    expect(cookieJar).toContain('SameSite=Lax')
    expect(cookieJar).toContain('Secure') // location.protocol === 'https:'
    expect(localStorageMock.getItem(CONSENT_COOKIE_NAME)).toBe(serializeConsentCookieValue('granted'))
  })

  it('notifica a los suscriptores al cambiar la decisión', () => {
    const listener = vi.fn()
    subscribeConsent(listener)

    setConsent('denied')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('permite cambiar una decisión posterior (denied -> granted)', () => {
    setConsent('denied')
    expect(hasAnalyticsConsent()).toBe(false)

    setConsent('granted')
    expect(getConsentSnapshot()).toBe('granted')
    expect(hasAnalyticsConsent()).toBe(true)
  })

  it('re-elegir el mismo valor no vuelve a notificar', () => {
    setConsent('granted')
    const listener = vi.fn()
    subscribeConsent(listener)

    setConsent('granted')
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('preferencias (enlace "Configurar cookies")', () => {
  it('openConsentPreferences abre y notifica; closeConsentPreferences cierra', () => {
    const listener = vi.fn()
    subscribeConsentPreferences(listener)

    openConsentPreferences()
    expect(getConsentPreferencesOpenSnapshot()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    closeConsentPreferences()
    expect(getConsentPreferencesOpenSnapshot()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('tomar una decisión desde el aviso reabierto lo cierra', () => {
    __resetConsentStoreForTests('denied')
    openConsentPreferences()
    expect(getConsentPreferencesOpenSnapshot()).toBe(true)

    setConsent('granted')
    expect(getConsentPreferencesOpenSnapshot()).toBe(false)
  })
})
