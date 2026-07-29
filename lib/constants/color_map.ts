import { APPAREL_COLOR_PALETTE } from './color_palette'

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

// Además de COLOR_MAP (colores "clásicos" con nombre en minúscula), busca en
// APPAREL_COLOR_PALETTE — la paleta que usa ColorPickerModal para crear
// colores personalizados (ej. "Naranja", "Verde Militar"). Sin esto,
// cualquier color personalizado creado desde esa paleta caía siempre al gris
// de fallback al mostrarse (en el admin y en la tienda), porque su nombre
// nunca estaba en COLOR_MAP.
export function getColorValue(colorName: string): string {
  const key = colorName.trim().toLowerCase()

  if (COLOR_MAP[key]) return COLOR_MAP[key]

  const paletteMatch = APPAREL_COLOR_PALETTE.find((swatch) => swatch.name.trim().toLowerCase() === key)
  if (paletteMatch) return paletteMatch.hex

  return FALLBACK_COLOR
}
