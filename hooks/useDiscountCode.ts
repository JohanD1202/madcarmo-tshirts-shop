'use client'

import { useState, useTransition } from 'react'
import { applyDiscountCodeAction } from '@/lib/actions/discount_code_actions'
import type { AppliedDiscountCode } from '@/lib/checkout/checkout_utils'
import type { DiscountCodeInvalidReason } from '@/types/database'

export type DiscountCodeStatus = 'idle' | 'applying' | 'applied' | 'error'

export type DiscountCodeState = {
  input: string
  status: DiscountCodeStatus
  errorMessage: string | null
  applied: AppliedDiscountCode | null
  setInput: (value: string) => void
  apply: (email: string) => void
  remove: () => void
}

const INVALID_REASON_MESSAGES: Record<DiscountCodeInvalidReason, string> = {
  empty: 'Ingresa un código de descuento.',
  invalid_email: 'Ingresa tu correo electrónico antes de aplicar un cupón.',
  not_found: 'Código de descuento no válido.',
  already_redeemed: 'Este código ya fue redimido.',
}

const UNEXPECTED_ERROR_MESSAGE = 'Ocurrió un error inesperado. Intenta de nuevo.'

// Requisito 6: el campo solo acepta MAYÚSCULAS/números/guión — nunca deja
// escribir ni pegar minúsculas. El backend (evaluate_discount_code) igual
// normaliza y valida de forma estricta, así que esto es solo UX, nunca la
// única defensa.
export function normalizeDiscountCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9-]/g, '')
}

// Estado del cupón del checkout — UNA sola instancia vive en
// app/carrito/page.tsx (nunca dentro de CheckoutTotals, que se renderiza
// varias veces a la vez en distintos breakpoints/pasos, ver
// components/checkout/CheckoutTotals.tsx) y baja como props controladas a
// donde se necesite mostrar/editar, para que dos renders simultáneos del
// mismo checkout nunca muestren estados de cupón distintos.
//
// Aplicar (`apply`) es de solo lectura: llama a applyDiscountCodeAction
// (validate_discount_code, Postgres) tantas veces como el comprador
// quiera sin redimir nada (requisito 8) — la redención real ocurre
// exclusivamente cuando el pago se aprueba (finalize_wompi_payment_attempt).
export function useDiscountCode(): DiscountCodeState {
  const [input, setInputState] = useState('')
  const [status, setStatus] = useState<DiscountCodeStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [applied, setApplied] = useState<AppliedDiscountCode | null>(null)
  const [isPending, startTransition] = useTransition()

  function setInput(value: string) {
    setInputState(normalizeDiscountCodeInput(value))
    setErrorMessage(null)
  }

  function apply(email: string) {
    if (isPending) return // evita múltiples requests simultáneos (requisito 17)

    const trimmed = input.trim()
    if (!trimmed) {
      setStatus('error')
      setErrorMessage(INVALID_REASON_MESSAGES.empty)
      return
    }

    setErrorMessage(null)

    startTransition(async () => {
      const result = await applyDiscountCodeAction(trimmed, email)

      if (result.status === 'valid') {
        setApplied({ code: result.code, discountType: result.discountType, discountValue: result.discountValue })
        setStatus('applied')
        return
      }

      setApplied(null)
      setStatus('error')
      setErrorMessage(result.status === 'invalid' ? INVALID_REASON_MESSAGES[result.reason] : UNEXPECTED_ERROR_MESSAGE)
    })
  }

  // "Quitar cupón" (requisito 17): el descuento desaparece y el total
  // vuelve al original — el código NUNCA queda redimido por haberlo
  // aplicado y quitado, solo se limpia la vista previa local.
  function remove() {
    setApplied(null)
    setStatus('idle')
    setErrorMessage(null)
    setInputState('')
  }

  return { input, status: isPending ? 'applying' : status, errorMessage, applied, setInput, apply, remove }
}
