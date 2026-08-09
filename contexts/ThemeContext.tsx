'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { THEME_COOKIE_MAX_AGE, THEME_COOKIE_NAME, type Theme } from '@/lib/constants/theme'

type ThemeContextValue = {
  theme: Theme
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

// Única fuente de verdad del tema: la cookie `madcarmo-theme` (ver
// lib/constants/theme.ts). app/layout.tsx (Server Component) la lee en cada
// request y renderiza la clase `dark` en <html> directamente en el HTML
// inicial — por eso `initialTheme` llega acá ya correcto tanto en el server
// como en el primer render del cliente, sin necesidad de un <script> inline
// que la corrija después (ese <script> era el nodo que una extensión del
// navegador podía interceptar antes de la hidratación). No hay flash ni
// hydration mismatch porque servidor y cliente parten del mismo valor.
export function ThemeProvider({
  children,
  initialTheme,
}: {
  children: React.ReactNode
  initialTheme: Theme
}) {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark'
      document.documentElement.classList.toggle('dark', next === 'dark')
      document.cookie = `${THEME_COOKIE_NAME}=${next}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`
      return next
    })
  }, [])

  const value = useMemo<ThemeContextValue>(() => ({ theme, toggleTheme }), [theme, toggleTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme debe usarse dentro de un ThemeProvider')
  return context
}
