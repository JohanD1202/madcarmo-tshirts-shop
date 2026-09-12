'use client'

import { openConsentPreferences } from '@/lib/consent/consent_store'

// Enlace "Configurar cookies" del footer. Reabre el aviso de cookies
// (CookieBanner, montado en app/layout.tsx) para que el visitante pueda
// cambiar una decisión ya tomada — derecho a revocar el consentimiento
// (Ley 1581 de 2012, art. 8). Estilado igual que los <Link> del acordeón de
// "Información legal" para no romper la fila.
export default function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={openConsentPreferences}
      className="text-left transition hover:text-black dark:hover:text-white"
    >
      Configurar cookies
    </button>
  )
}
