import { bogotaWallClockToISOString } from '@/lib/utils/bogota_time'
import type { CampaignType } from '@/types/database'

export type CampaignDefaultSchedule = {
  startsAt: string
  endsAt: string
}

const d = bogotaWallClockToISOString

// Horarios predeterminados 2026, únicos y centralizados — CampaignForm.tsx
// es el único lugar que los consulta (para el checkbox "Usar horario
// predeterminado"); el resto del código (Home, contador, getActiveCampaign)
// solo trabaja con starts_at/ends_at ya resueltos en la campaña, así que no
// necesita conocer esta tabla. Agregar/cambiar un default en el futuro solo
// debería tocar este archivo.
//
// Tipos SIN entrada acá (deliberadamente, sin horario predeterminado):
//   - "normal": nombre y fechas completamente libres (antes "otro").
//   - "colombia": puede usarse para partido, independencia, 7 de agosto,
//     etc. — cada uno con fechas distintas, no hay un default sensato.
//   - "night_sale": no usa starts_at/ends_at libres en absoluto (el admin
//     solo elige días, las horas 6PM-6AM son fijas), ver
//     lib/utils/night_sale.ts.
export const CAMPAIGN_DEFAULT_SCHEDULES: Partial<Record<CampaignType, CampaignDefaultSchedule>> = {
  reyes_magos: {
    startsAt: d(2027, 1, 4, 0, 0, 0),
    endsAt: d(2027, 1, 7, 23, 59, 59),
  },
  san_valentin: {
    startsAt: d(2026, 2, 1, 0, 0, 0),
    endsAt: d(2026, 2, 15, 23, 59, 59),
  },
  semana_santa: {
    startsAt: d(2026, 3, 23, 0, 0, 0),
    endsAt: d(2026, 4, 5, 23, 59, 59),
  },
  dia_de_la_madre: {
    startsAt: d(2026, 5, 1, 0, 0, 0),
    endsAt: d(2026, 5, 17, 23, 59, 59),
  },
  dia_del_padre: {
    startsAt: d(2026, 6, 8, 0, 0, 0),
    endsAt: d(2026, 6, 22, 23, 59, 59),
  },
  hot_sale: {
    startsAt: d(2026, 10, 20, 0, 0, 0),
    endsAt: d(2026, 10, 24, 23, 59, 59),
  },
  // Empieza justo el segundo después de que Hot Sale termina (24 oct
  // 23:59:59 → 25 oct 00:00:00) — sin solapamiento, compatible con
  // campaigns_no_overlap tal cual.
  halloween: {
    startsAt: d(2026, 10, 25, 0, 0, 0),
    endsAt: d(2026, 11, 1, 23, 59, 59),
  },
  black_friday: {
    startsAt: d(2026, 11, 20, 0, 0, 0),
    endsAt: d(2026, 11, 27, 23, 59, 59),
  },
  cyberlunes: {
    startsAt: d(2026, 11, 28, 0, 0, 0),
    endsAt: d(2026, 11, 30, 23, 59, 59),
  },
  navidad: {
    startsAt: d(2026, 12, 1, 0, 0, 0),
    endsAt: d(2026, 12, 25, 23, 59, 59),
  },
  ano_viejo: {
    startsAt: d(2026, 12, 26, 0, 0, 0),
    endsAt: d(2026, 12, 31, 23, 59, 59),
  },
  // Empieza exactamente al terminar Año Viejo (31 dic 23:59:59 → 1 ene
  // 00:00:00), sin segundo de solapamiento.
  ano_nuevo: {
    startsAt: d(2027, 1, 1, 0, 0, 0),
    endsAt: d(2027, 1, 3, 23, 59, 59),
  },
  summer: {
    startsAt: d(2026, 6, 1, 0, 0, 0),
    endsAt: d(2026, 9, 1, 0, 0, 0),
  },
}
