'use client'

import { useEffect, useRef, useState } from 'react'
import { getNewsletterCheckoutBenefitAction, type NewsletterCheckoutBenefit } from '@/lib/actions/newsletter_actions'

const DEBOUNCE_MS = 400

const NO_BENEFIT: NewsletterCheckoutBenefit = { eligible: false, percentage: 0 }

// Vista previa del descuento de primera compra del Newsletter para el
// checkout (ver requisito 26: nunca mostrar un -X% ficticio). Cada cambio
// de `email` reprograma una consulta real a
// getNewsletterCheckoutBenefitAction (Server Action, nunca confiada tal
// cual por create_checkout_order — esta vista previa es solo para la UI,
// ver computeCheckoutSummary). Mismo patrón de debounce + requestId que
// useProductSearch (evita que una respuesta vieja pise una más nueva).
export function useNewsletterCheckoutBenefit(email: string): NewsletterCheckoutBenefit {
  const [benefit, setBenefit] = useState<NewsletterCheckoutBenefit>(NO_BENEFIT)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestIdRef = useRef(0)

  useEffect(() => {
    const trimmedEmail = email.trim()

    if (debounceRef.current) clearTimeout(debounceRef.current)

    // Todo el trabajo (incluido resetear a NO_BENEFIT para un correo
    // vacío/inválido) queda dentro del callback del timer, nunca síncrono
    // en el cuerpo del efecto (evita cascading renders, ver
    // react-hooks/set-state-in-effect) — mismo principio que useProductSearch.
    const requestId = ++requestIdRef.current
    debounceRef.current = setTimeout(() => {
      if (!/\S+@\S+\.\S+/.test(trimmedEmail)) {
        if (requestId === requestIdRef.current) setBenefit(NO_BENEFIT)
        return
      }

      getNewsletterCheckoutBenefitAction(trimmedEmail)
        .then((result) => {
          if (requestId === requestIdRef.current) setBenefit(result)
        })
        .catch(() => {
          if (requestId === requestIdRef.current) setBenefit(NO_BENEFIT)
        })
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [email])

  return benefit
}
