'use client'

import { useEffect, useState } from 'react'

// Cuenta regresiva de un segundo en un segundo, extraída de los 3 lugares
// que la duplicaban (Registro, y las tarjetas de Contraseña/Correo de
// AuthenticationSection.tsx) — mismo patrón que ya usaban: un número que
// baja solo hasta 0 mientras sea > 0. El valor inicial que se le pase a
// `setSeconds` es lo único que decide si arranca por un envío exitoso
// (RESEND_COOLDOWN_SECONDS) o por haber chocado contra el cooldown real del
// servidor (ver parseCooldownSeconds en verification_code_messages.ts) —
// este hook no distingue entre esos casos, solo hace tictac.
export function useResendCooldown(): [number, (seconds: number) => void] {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (seconds <= 0) return
    const timer = setTimeout(() => setSeconds((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])

  return [seconds, setSeconds]
}
