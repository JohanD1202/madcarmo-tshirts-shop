// Normaliza el nombre de un municipio para comparaciones robustas:
// minusculas, sin tildes/diacriticos, sin espacios sobrantes. Evita que
// "Tulua" / "tulua" / "TULUA" se traten como ciudades distintas.
//
// En el checkout el municipio se elige de un <select> poblado desde el
// catalogo oficial (lib/data/colombia_locations.ts), asi que el valor
// guardado ya es canonico ("Tulua"); esta normalizacion es defensa en
// profundidad y cubre direcciones guardadas/importadas con otro formato.
//
// DEBE producir el mismo resultado que public.normalize_city_name en la BD
// (ver 20261006000000_shipping_cost_rules.sql) - se comparan entre si.

// Rango Unicode de marcas diacriticas combinantes (U+0300-U+036F): lo que
// deja normalize("NFD") tras separar cada letra de su tilde.
const COMBINING_DIACRITICS = /[\u0300-\u036f]/g

export function normalizeCityName(city: string): string {
  return city.normalize('NFD').replace(COMBINING_DIACRITICS, '').toLowerCase().trim()
}
