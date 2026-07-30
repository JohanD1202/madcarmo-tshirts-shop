export type ApparelColorSwatch = {
  name: string
  hex: string
}

// Paleta orientada a catálogo de ropa (no un selector RGB/CMYK crudo, que
// está pensado para pantalla/impresión) — usada por ColorPickerModal para
// que el admin elija un color visualmente al crear una variante
// personalizada. El nombre es solo una sugerencia inicial: el input sigue
// siendo editable porque lo que se guarda es el nombre comercial, no el hex
// (tshirt_variants.color es texto libre, ver migraciones existentes).
export const APPAREL_COLOR_PALETTE: ApparelColorSwatch[] = [
  { name: 'Negro', hex: '#000000' },
  { name: 'Blanco', hex: '#FFFFFF' },
  { name: 'Gris', hex: '#9CA3AF' },
  { name: 'Gris Oscuro', hex: '#4B5563' },
  { name: 'Azul Marino', hex: '#1E3A8A' },
  { name: 'Azul Cielo', hex: '#38BDF8' },
  { name: 'Celeste', hex: '#7DD3FC' },
  { name: 'Rojo', hex: '#DC2626' },
  { name: 'Rojo Vino', hex: '#7F1D1D' },
  { name: 'Verde Militar', hex: '#4B5320' },
  { name: 'Verde Oliva', hex: '#808000' },
  { name: 'Verde', hex: '#16A34A' },
  { name: 'Beige Arena', hex: '#E3D5B8' },
  { name: 'Camel', hex: '#C19A6B' },
  { name: 'Café', hex: '#5C4033' },
  { name: 'Rosa', hex: '#EC4899' },
  { name: 'Fucsia', hex: '#D6336C' },
  { name: 'Morado', hex: '#7C3AED' },
  { name: 'Lila', hex: '#C4B5FD' },
  { name: 'Amarillo Mostaza', hex: '#D4A017' },
  { name: 'Naranja', hex: '#EA580C' },
  { name: 'Turquesa', hex: '#14B8A6' },
]
