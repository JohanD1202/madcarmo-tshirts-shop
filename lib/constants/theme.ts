export type Theme = 'light' | 'dark'

// Única fuente de verdad del tema: una cookie (no localStorage) porque el
// Server Component raíz (app/layout.tsx) necesita poder leerla en el
// request para renderizar la clase `dark` en <html> desde el servidor. Así
// el HTML inicial ya sale con el tema correcto y no hace falta ningún
// <script> inline que la corrija en el cliente antes de hidratar.
export const THEME_COOKIE_NAME = 'madcarmo-theme'
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
