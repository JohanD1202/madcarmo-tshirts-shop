import type { ReactNode } from 'react'

export type ToastType = 'success' | 'error' | 'info'

// bottom-right es el default histórico (carrito, formularios de admin,
// etc. — ver ToastViewport.tsx); bottom-left lo usan específicamente los
// mensajes de Favoritos (ver FavoritesContext.tsx), sin mover el resto de
// la app.
export type ToastPosition = 'bottom-right' | 'bottom-left'

export type Toast = {
  id: string
  // ReactNode (no solo string) para mensajes con enlaces clickeables (ej.
  // "Ver Favoritos", "Regístrate. Iniciar Sesión" — ver
  // FavoritesContext.tsx). Un string sigue siendo válido: la mayoría de
  // los toasts existentes lo usan así.
  message: ReactNode
  type: ToastType
  position: ToastPosition
}
