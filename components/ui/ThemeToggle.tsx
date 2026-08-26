'use client'

import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'

// Fondo/ícono fijos (blanco+negro en claro, mismo dark:bg-gray-900 del
// Header en oscuro+blanco) — a propósito NO usa tokens de campaña
// (countdown_bg_color/text_color): el botón vive en la fila de íconos del
// navbar (ver Header.tsx, junto al carrito), fuera de CampaignCountdownBar,
// así que su apariencia no debe cambiar aunque el admin cambie los colores
// de la campaña activa.
const DEFAULT_CLASSNAME =
  'inline-flex items-center justify-center rounded-full p-1.5 bg-white text-black hover:bg-gray-100 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800 transition-colors shrink-0'

type ThemeToggleProps = {
  // Override opcional de clases del botón — usado por el navbar móvil (ver
  // Header.tsx) para un área táctil más compacta que la de desktop.
  className?: string
  // Tamaño del ícono (Sun/Moon), por defecto 25 (mismo valor que usaba el
  // navbar desktop antes de este prop) — el navbar móvil pasa un valor
  // menor. No cambia el funcionamiento del tema, solo su tamaño visual.
  size?: number
}

// Único botón de modo oscuro de toda la app (vive en el navbar, ver
// Header.tsx: fila de íconos a la derecha, inmediatamente a la izquierda del
// carrito, tanto en la versión desktop como en la móvil). `theme` viene de
// ThemeProvider ya inicializado con el valor leído por el servidor (ver
// app/layout.tsx), así que es correcto desde el primer render tanto en
// servidor como en cliente.
export default function ThemeToggle({ className, size = 25 }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme()

  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className={className ?? DEFAULT_CLASSNAME}
    >
      {isDark ? <Sun size={size} /> : <Moon size={size} />}
    </button>
  )
}
