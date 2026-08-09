// Forma de cada entrada de lib/data/colombia_locations.json: un
// departamento y la lista de municipios que le pertenecen (usado por los
// selects dependientes de Departamento/Municipio en el checkout).
export type ColombiaDepartment = {
  name: string
  municipalities: string[]
}
