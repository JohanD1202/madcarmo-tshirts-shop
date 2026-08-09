import type { ColombiaDepartment } from '@/types/colombia'
import colombiaLocationsData from './colombia_locations.json'

// colombia_locations.json: array de ColombiaDepartment (32 departamentos,
// cada uno con su lista de municipios; ver types/colombia.ts). El JSON se
// agrega por separado — este módulo solo lo tipa y expone helpers para
// consumirlo desde los selects de Departamento/Municipio del checkout.
export const COLOMBIA_DEPARTMENTS = colombiaLocationsData as ColombiaDepartment[]

export function getDepartments(): ColombiaDepartment[] {
  return COLOMBIA_DEPARTMENTS
}

// Municipios del departamento seleccionado, o [] si no hay selección /
// el nombre no coincide — así el select de Municipio puede quedar
// deshabilitado con una lista vacía en vez de manejar un caso especial.
export function getMunicipalitiesByDepartment(department: string): string[] {
  return COLOMBIA_DEPARTMENTS.find((d) => d.name === department)?.municipalities ?? []
}
