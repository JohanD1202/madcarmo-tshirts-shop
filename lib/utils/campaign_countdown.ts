// Contador regresivo de campaña — funciones puras, sin dependencia de
// Supabase ni de bogota_time.ts a propósito: `ends_at` es un TIMESTAMPTZ
// (ISO con offset explícito, ej. "...+00:00"), así que `new Date(ends_at)`
// ya apunta al instante real sin importar la zona horaria del navegador o
// servidor donde corra este código — no hace falta (ni se debe) sumar o
// restar 5 horas a mano aquí, esa aritmética fija solo aplica al convertir
// <input type="datetime-local"> sin zona horaria, ver bogota_time.ts.
export type CampaignCountdown = {
  days: number
  hours: number
  minutes: number
  seconds: number
  ended: boolean
}

export function getCampaignCountdown(endsAtIso: string, now: Date = new Date()): CampaignCountdown {
  const diffMs = new Date(endsAtIso).getTime() - now.getTime()

  if (diffMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true }
  }

  const totalSeconds = Math.floor(diffMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return { days, hours, minutes, seconds, ended: false }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

// Formato pedido: "03 días 14 horas 27 minutos 52 segundos".
export function formatCampaignCountdown(countdown: CampaignCountdown): string {
  return `${pad(countdown.days)} días ${pad(countdown.hours)} horas ${pad(countdown.minutes)} minutos ${pad(countdown.seconds)} segundos`
}
