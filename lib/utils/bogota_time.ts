// ============================================================
// Zona horaria oficial de Madcarmo: America/Bogota (Colombia), UTC-5.
// ============================================================
// Colombia NO observa horario de verano: su offset respecto a UTC es
// siempre exactamente -5 horas, hoy y en cualquier fecha futura. Por eso
// esta utilidad no depende de Intl.DateTimeFormat ni de una base de datos
// de zonas horarias (que podría no coincidir entre el navegador del
// admin, el servidor y el build) — un desplazamiento fijo de 5 horas es
// matemáticamente exacto para Bogotá, y por lo tanto 100% determinista sin
// importar dónde se ejecute este código.
//
// Toda fecha/hora que un admin introduce o lee en el panel (campañas,
// promociones) debe pasar por estas funciones — nunca por `new Date(x)`
// directo sobre un string de <input type="datetime-local"> (que no trae
// zona horaria y se interpretaría con la del entorno de ejecución, no la
// de Bogotá) ni por `toLocaleString`/`toLocaleDateString` sin `timeZone`
// explícito (que también usa la zona del entorno, no la de Bogotá).
export const BOGOTA_UTC_OFFSET_HOURS = 5
const BOGOTA_ISO_OFFSET = '-05:00'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

type BogotaParts = {
  year: number
  month: number
  day: number
  hours: number
  minutes: number
  seconds: number
}

// Componentes de fecha/hora en Bogotá a partir de cualquier timestamp UTC
// (el formato que devuelve Supabase para TIMESTAMPTZ). Se restan las 5
// horas fijas en milisegundos y se leen los getters *UTC* del resultado
// (getUTCFullYear, getUTCHours...) en vez de los locales (getFullYear,
// getHours...) — así el cálculo nunca depende de la zona horaria del
// navegador/SO/servidor donde corra este código, solo de la aritmética.
export function bogotaParts(isoValue: string): BogotaParts {
  const shifted = new Date(new Date(isoValue).getTime() - BOGOTA_UTC_OFFSET_HOURS * 60 * 60 * 1000)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
  }
}

// Convierte el valor de un <input type="datetime-local"> ("YYYY-MM-
// DDTHH:mm", SIN zona horaria) al instante UTC correcto, interpretándolo
// explícitamente como hora de pared de Bogotá — nunca como hora local del
// servidor donde corre la Server Action. Anexar el offset fijo "-05:00"
// antes de parsear hace que `Date` calcule el instante UTC correcto sin
// importar en qué zona horaria corra el proceso: a diferencia de un string
// sin offset, uno CON offset explícito siempre se interpreta igual en
// cualquier entorno.
export function bogotaDatetimeLocalToISOString(value: string | null): string | null {
  if (!value) return null
  return new Date(`${value}:00${BOGOTA_ISO_OFFSET}`).toISOString()
}

// Convierte un timestamp almacenado (ISO/UTC, tal como lo devuelve
// Supabase) al formato que exige <input type="datetime-local">
// ("YYYY-MM-DDTHH:mm"), representando la hora de pared de Bogotá — nunca
// un recorte crudo del string UTC (que mostraría la hora UTC como si fuera
// de Bogotá) ni la hora local del navegador.
export function isoToBogotaDatetimeLocal(value: string | null): string {
  if (!value) return ''
  const { year, month, day, hours, minutes } = bogotaParts(value)
  return `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}`
}

// Igual que isoToBogotaDatetimeLocal pero solo la fecha ("YYYY-MM-DD"),
// para precargar <input type="date"> — usado por Night Sale, donde el
// admin solo elige días (nunca horas, ver lib/utils/night_sale.ts).
export function isoToBogotaDateInput(value: string | null): string {
  if (!value) return ''
  const { year, month, day } = bogotaParts(value)
  return `${year}-${pad(month)}-${pad(day)}`
}

// Construye el instante UTC (ISO) correspondiente a una hora de pared de
// Bogotá dada por componentes explícitos — mismo truco de offset fijo
// "-05:00" que bogotaDatetimeLocalToISOString, pero con segundos
// explícitos (necesario para horarios predeterminados como "23:59:59", que
// <input type="datetime-local"> no puede expresar). Única función que debe
// construir instantes de Bogotá a partir de Y-M-D-H-M-S sueltos — evita
// que otros módulos (horarios predeterminados, Night Sale) reimplementen
// el offset por su cuenta.
export function bogotaWallClockToISOString(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
  seconds = 0
): string {
  return new Date(
    `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}${BOGOTA_ISO_OFFSET}`
  ).toISOString()
}

// Formato canónico de fecha/hora de Madcarmo: "D/M/YYYY, H:MM:SS AM/PM" en
// hora de Bogotá — mismo estilo que ya usaba la app vía
// toLocaleString('es-CO') (día/mes/año sin ceros a la izquierda, hora en
// formato 12h), pero construido a mano en vez de con Intl/locale por dos
// razones: (1) el locale es-CO produce "a. m."/"p. m." en vez de "AM"/
// "PM", y (2) toLocaleString sin `timeZone` explícito usa la zona horaria
// del entorno de ejecución (navegador o servidor), nunca garantizado que
// sea Bogotá.
export function formatBogotaDateTime(value: string): string {
  const { year, month, day, hours, minutes, seconds } = bogotaParts(value)
  const period = hours >= 12 ? 'PM' : 'AM'
  const hour12 = hours % 12 || 12
  return `${day}/${month}/${year}, ${hour12}:${pad(minutes)}:${pad(seconds)} ${period}`
}

// Variante solo-fecha del formato anterior ("D/M/YYYY"), para vistas que no
// necesitan mostrar la hora (ej. fecha de creación de una etiqueta).
export function formatBogotaDate(value: string): string {
  const { year, month, day } = bogotaParts(value)
  return `${day}/${month}/${year}`
}
