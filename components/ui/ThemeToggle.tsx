'use client'

import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'

const DEFAULT_CLASSNAME =
  'inline-flex items-center justify-center rounded-full p-1.5 text-gray-700 hover:bg-black/10 dark:text-gray-200 dark:hover:bg-white/10 transition-colors shrink-0'

type ThemeToggleProps = {
  // Override completo de clases del botón. Los íconos de lucide-react usan
  // `currentColor` por defecto, así que omitir una clase `text-*` acá hace
  // que hereden el `color` del contenedor — necesario en
  // CampaignCountdownBar.tsx, donde el fondo/texto de la barra son colores
  // arbitrarios definidos por la campaña (countdown_bg_color/text_color) y
  // no el gris fijo de por defecto, que podría no contrastar bien.
  className?: string
}

// Único botón de modo oscuro de toda la app (vive en la barra
// gris/campaña del Header — ver CampaignCountdownBar.tsx y el fallback sin
// campaña en Header.tsx). `theme` viene de ThemeProvider ya inicializado
// con el valor leído por el servidor (ver app/layout.tsx), así que es
// correcto desde el primer render tanto en servidor como en cliente.
export default function ThemeToggle({ className }: ThemeToggleProps) {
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
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
