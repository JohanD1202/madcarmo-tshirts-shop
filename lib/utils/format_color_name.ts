// Normaliza el nombre de un color a Title Case ("azul marino" -> "Azul
// Marino") para mostrarlo en tienda/admin y para guardarlo así al crear un
// color personalizado — nunca se compara ni se busca con este valor (los
// lookups contra COLOR_MAP siguen usando .toLowerCase(), ver
// lib/constants/color_map.ts), es solo formato de presentación/almacenamiento.
export function formatColorName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}
