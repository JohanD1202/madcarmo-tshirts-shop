const COLOR_MAP: Record<string, string> = {
  negro: '#000000',
  blanco: '#FFFFFF',
  gris: '#9CA3AF',
  azul: '#2563EB',
  celeste: '#38BDF8',
  rojo: '#DC2626',
  verde: '#16A34A',
  amarillo: '#FACC15',
  rosa: '#EC4899',
  morado: '#7C3AED',
  crema: '#F5F0E1',
}

const FALLBACK_COLOR = '#9CA3AF'

export const KNOWN_COLORS = Object.keys(COLOR_MAP)

export function getColorValue(colorName: string): string {
  return COLOR_MAP[colorName.trim().toLowerCase()] ?? FALLBACK_COLOR
}
