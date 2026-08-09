'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'madcarmo-theme'

type ThemeContextValue = {
  theme: Theme
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

// Arranca siempre en 'light': es lo único que puede coincidir con el HTML
// que generó el servidor (que no tiene forma de leer localStorage). El
// script inline `id="theme-init"` en app/layout.tsx (strategy
// beforeInteractive) ya aplicó la clase `dark` al <html> ANTES de que React
// hidrate si corresponde — así que el usuario nunca ve un flash de colores:
// el `useEffect` de acá solo "pone al día" este estado leyendo la clase real
// del DOM una vez montado, para que toggleTheme/ThemeToggle sepan en qué
// tema están. Ver también <html suppressHydrationWarning> en layout.tsx,
// necesario porque el DOM real (con `dark` ya aplicado por el script) puede
// no coincidir con el `className` que React calculó en el server.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark')
    /* eslint-disable react-hooks/set-state-in-effect -- hidratación única
       leyendo la clase real del DOM (aplicada por el script inline antes de
       hidratar) al montar, no una sincronización derivada de props/estado. */
    setTheme(isDark ? 'dark' : 'light')
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark'
      document.documentElement.classList.toggle('dark', next === 'dark')
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // localStorage puede fallar (modo privado, cuota, etc.) — el toggle
        // sigue funcionando para la sesión actual, solo no persiste.
      }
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
