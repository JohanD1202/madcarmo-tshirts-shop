'use client'

import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import ColorSelector from '@/components/ui/ColorSelector'

type CapColorSwatchPickerProps = {
  color: string
  colorHex: string
  onChange: (value: { color: string; colorHex: string }) => void
}

// Mismo catálogo — literalmente el mismo import, KNOWN_COLORS de
// lib/constants/color_map.ts — que "Nueva Camiseta" ofrece por defecto (ver
// BulkVariantsPicker.tsx: `KNOWN_COLORS.map(formatColorName)`, la lista que
// se ve al crear una camiseta nueva antes de agregar cualquier variante
// personalizada). Nunca una lista propia de Gorras: si mañana se agrega o
// renombra un color en KNOWN_COLORS, esta lista lo refleja automáticamente
// sin tocar este archivo.
const CATALOG_COLOR_NAMES = KNOWN_COLORS.map(formatColorName)

// Selector de color de gorra — envoltorio delgado sobre ColorSelector, el
// MISMO componente (mismo diseño/borde negro/forma/colores mostrados
// debajo/estados/interacciones) que ya usan las variantes de Camisetas
// (ver ProductPurchasePanel/BulkVariantsPicker), acá en modo de selección
// única contra el catálogo compartido en vez de selección múltiple contra
// los colores ya agregados como variante — una gorra tiene exactamente 1
// color (ver 20260828000002_cap_color.sql), no una lista. El hex tampoco se
// resuelve con una paleta propia: getColorValue (color_map.ts) es la misma
// función que ColorSelector/VariantDisplay usan en toda la app para
// resolver nombre → hex. Usado por CapForm (CRUD individual) y por los 3
// puntos de Carga/Edición Masiva (BulkCapGlobalConfigForm,
// BulkCapEditGlobalConfigForm, BulkCapCategoryModal) — cero lógica de
// selección duplicada entre ellos.
export default function CapColorSwatchPicker({ color, onChange }: CapColorSwatchPickerProps) {
  function handleSelect(name: string) {
    onChange({ color: name, colorHex: getColorValue(name) })
  }

  function isSelected(name: string): boolean {
    return color.trim().toLowerCase() === name.toLowerCase()
  }

  return <ColorSelector colors={CATALOG_COLOR_NAMES} isSelected={isSelected} onSelect={handleSelect} />
}
