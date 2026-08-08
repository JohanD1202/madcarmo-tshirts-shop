import { bogotaParts, bogotaWallClockToISOString } from './bogota_time'

// Night Sale solo está activa de 6:00 PM a 6:00 AM (hora de Bogotá) del día
// siguiente — nunca durante el día. El admin solo elige fecha inicial y
// fecha final (sin horas libres); estas constantes son las únicas horas
// válidas para este tipo de campaña, ver buildNightSaleSchedule.
export const NIGHT_SALE_START_HOUR = 18 // 6:00 PM
export const NIGHT_SALE_END_HOUR = 6 // 6:00 AM

type NightSaleSchedule = { startsAt: string; endsAt: string }

// A partir de las dos fechas ("YYYY-MM-DD", tal como las entrega
// <input type="date">) construye el rango exterior de la campaña: la
// primera noche empieza a las 6:00 PM del día inicial, la última ventana
// termina a las 6:00 AM del día final. Ej. inicio=6 ago, fin=8 ago -> the
// noches del 6 y el 7 de agosto, terminando la mañana del 8. Ese rango
// exterior es un tstzrange normal, compatible con campaigns_no_overlap sin
// tocar la constraint — lo que varía es solo cómo se interpreta "activa"
// dentro de él (ver isWithinNightSaleWindow).
export function buildNightSaleSchedule(startDate: string, endDate: string): NightSaleSchedule | null {
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate)
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate)
  if (!startMatch || !endMatch) return null

  const startsAt = bogotaWallClockToISOString(
    Number(startMatch[1]),
    Number(startMatch[2]),
    Number(startMatch[3]),
    NIGHT_SALE_START_HOUR,
    0,
    0
  )
  const endsAt = bogotaWallClockToISOString(
    Number(endMatch[1]),
    Number(endMatch[2]),
    Number(endMatch[3]),
    NIGHT_SALE_END_HOUR,
    0,
    0
  )

  return { startsAt, endsAt }
}

// ¿El instante `nowIso` cae dentro de una ventana nocturna (18:00-06:00
// Bogotá)? No basta con que esté dentro de starts_at/ends_at de la campaña
// (eso cubriría también las tardes intermedias) — ver getActiveCampaign en
// campaigns_service.ts, que combina ambos chequeos.
export function isWithinNightSaleWindow(nowIso: string): boolean {
  const { hours } = bogotaParts(nowIso)
  return hours >= NIGHT_SALE_START_HOUR || hours < NIGHT_SALE_END_HOUR
}

// Fin de la ventana nocturna EN CURSO, asumiendo que `nowIso` ya está
// dentro de una (ver isWithinNightSaleWindow) — usado por el contador
// (CampaignCountdownBar) para saber hasta cuándo contar. Si son las 22:00
// del día D, la ventana termina a las 6:00 AM del día D+1. Si son las 2:00
// AM del día D, termina a las 6:00 AM del mismo día D.
export function getCurrentNightSaleWindowEnd(nowIso: string): string {
  const { year, month, day, hours } = bogotaParts(nowIso)

  if (hours < NIGHT_SALE_END_HOUR) {
    return bogotaWallClockToISOString(year, month, day, NIGHT_SALE_END_HOUR, 0, 0)
  }

  // Estamos en la franja de la noche (>= 18h): termina al amanecer del día
  // calendario siguiente. Date.UTC solo se usa para el acarreo de fecha
  // (31 dic + 1 día -> 1 ene del año siguiente) — es aritmética de
  // calendario pura, no una conversión de zona horaria.
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1))
  return bogotaWallClockToISOString(
    nextDay.getUTCFullYear(),
    nextDay.getUTCMonth() + 1,
    nextDay.getUTCDate(),
    NIGHT_SALE_END_HOUR,
    0,
    0
  )
}
