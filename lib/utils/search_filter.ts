// Sanitiza un término de búsqueda de texto libre ANTES de interpolarlo en un
// patrón `column.ilike.%term%` dentro de un filtro PostgREST `.or(...)`.
//
// La sintaxis de `.or()` es una mini-DSL: `or=(cond1,cond2,...)` donde `,`
// separa condiciones, `( )` agrupan/anidan y `"` delimita un valor que
// contiene caracteres reservados. Interpolar input del usuario sin filtrar
// permite romper esa estructura (inyección de filtro): añadir condiciones,
// referenciar otras columnas o provocar errores de parseo.
//
// Estrategia: allowlist estricta. Se conservan letras (incl. acentos y ñ),
// dígitos, espacios y guion — que cubren cualquier nombre de producto o
// referencia real ("Camiseta Oversize Negra", "MDC-0042"). Se elimina TODO
// lo demás, incluidos:
//   * `, ( ) " '`  -> estructurales de la mini-DSL de .or()
//   * `\ : .`      -> escape / separador de recurso / separador field.op
//   * `% _`        -> comodines de LIKE (un `%` suelto convertiría la
//                     búsqueda en "match everything")
// El resultado se recorta a `maxLength` para acotar el coste de la consulta.
//
// Devuelve '' si tras sanear no queda nada útil — los llamadores omiten el
// filtro en ese caso (no aplican un `.or()` vacío que matchearía de más).
export function sanitizeIlikeSearchTerm(raw: string | null | undefined, maxLength = 80): string {
  return (raw ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

// Para valores que NO son texto libre de búsqueda sino un dato concreto
// (un email guardado, etc.) que se interpola en una condición de un filtro
// PostgREST `.or(...)` como `column.op.<value>`. PostgREST permite valores
// con caracteres reservados si van entre comillas dobles: `col.ilike."v,x"`.
// Se envuelve en comillas y se eliminan `"` y `\` del valor (un email/uuid
// legítimo nunca los tiene) para que el valor no pueda cerrar la comilla ni
// escapar de la condición.
export function quoteOrFilterValue(raw: string): string {
  return `"${(raw ?? '').replace(/["\\]/g, '')}"`
}
