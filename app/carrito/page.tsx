'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useCart } from '@/contexts/CartContext'
import { useToast } from '@/contexts/ToastContext'
import { useCheckoutBuyerInfo } from '@/hooks/useCheckoutBuyerInfo'
import { useSavedAddresses } from '@/hooks/useSavedAddresses'
import { useNewsletterCheckoutBenefit } from '@/hooks/useNewsletterCheckoutBenefit'
import { computeCheckoutSummary } from '@/lib/checkout/checkout_utils'
import { syncBuyerInfoToProfile } from '@/lib/checkout/checkout_profile_sync'
import { loadCheckoutStep, saveCheckoutStep, clearCheckoutStep } from '@/lib/checkout/checkout_step_storage'
import type { CheckoutDeliveryMethod, CheckoutStepStatus } from '@/types/checkout'
import EmptyCart from '@/components/cart/EmptyCart'
import Accordion from '@/components/ui/Accordion'
import CheckoutStepCard from '@/components/checkout/CheckoutStepCard'
import CheckoutSummaryStep from '@/components/checkout/CheckoutSummaryStep'
import BuyerInfoForm from '@/components/checkout/BuyerInfoForm'
import DeliveryMethodStep from '@/components/checkout/DeliveryMethodStep'
import PaymentMethodStep from '@/components/checkout/PaymentMethodStep'
import OrderSummarySidebar from '@/components/checkout/OrderSummarySidebar'
import CheckoutStepsHeader from '@/components/checkout/CheckoutStepsHeader'

const STEP_TITLES = ['Pedido', 'Información del cliente', 'Método de entrega', 'Pago'] as const

export default function CarritoPage() {
  const { items, isHydrated, setQuantity, removeItem, clear, refreshStock } = useCart()
  const { showToast } = useToast()

  // Corrección "límite de cantidad de gorras" (Fase 4A): al entrar al
  // checkout se vuelve a consultar disponibilidad real — complementa el
  // refresco de CartProvider (una vez por carga de la app) y el de
  // CartDrawer (al abrir), cubriendo también a quien llega directo a
  // /carrito (URL directa, volver atrás, marcador) sin haber abierto el
  // drawer antes.
  useEffect(() => {
    refreshStock()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe correr una vez, al montar esta página.
  }, [])
  const buyerInfo = useCheckoutBuyerInfo()
  const { addresses: savedAddresses, isLoading: savedAddressesLoading, isAuthenticated } = useSavedAddresses()
  // 'standard' por defecto: hoy es el único método de entrega que existe
  // (ver DELIVERY_OPTIONS en DeliveryMethodStep), así que obligar a un
  // click extra sobre un radio de una sola opción no aporta nada.
  const [deliveryMethod, setDeliveryMethod] = useState<CheckoutDeliveryMethod | null>('standard')
  const [currentStep, setCurrentStep] = useState(1)

  // Restaura el paso en el que estaba el comprador antes de salir a
  // /login (ver requisito "debe regresar específicamente al punto 3,
  // donde estaba"). Ajuste en el cuerpo del render (no en un useEffect):
  // React re-renderiza con el estado corregido ANTES de confirmar/pintar,
  // así que nunca se llega a mostrar un flash del paso 1 — a diferencia de
  // un efecto, que corre después del commit. `stepHydratedRef` es lectura
  // de inicialización perezosa de un ref durante el render (patrón
  // sancionado por React, ver "storing information from previous
  // renders"), así que esto corre una sola vez por instancia del
  // componente. En el servidor, loadCheckoutStep() siempre devuelve null
  // (no hay window), así que ahí nunca hace nada.
  const stepHydratedRef = useRef<true | null>(null)
  if (stepHydratedRef.current == null) {
    stepHydratedRef.current = true
    const savedStep = loadCheckoutStep()
    if (savedStep && savedStep !== 1) setCurrentStep(savedStep)
  }

  useEffect(() => {
    saveCheckoutStep(currentStep)
  }, [currentStep])

  // Vista previa (no autoritativa, ver useNewsletterCheckoutBenefit): se
  // reevalúa cada vez que cambia el correo tipeado en el paso 2. Antes de
  // que exista un correo, newsletterBenefit.eligible es false y el resumen
  // no muestra ningún descuento Newsletter (requisito 26).
  const newsletterBenefit = useNewsletterCheckoutBenefit(buyerInfo.data.customer.email)
  const summary = useMemo(() => computeCheckoutSummary(items, newsletterBenefit), [items, newsletterBenefit])

  // Autocompleta el paso de envío UNA sola vez con la dirección
  // predeterminada (o, si ninguna está marcada, la más reciente — ver
  // useSavedAddresses, que ya ordena por created_at desc) apenas ambas
  // fuentes de datos están listas. `appliedRef` evita que se repita en
  // renders posteriores; el chequeo de "pristine" evita pisar datos que el
  // usuario ya haya escrito a mano o que ya venían guardados en
  // localStorage de una sesión de checkout anterior (ver checkout_storage.ts).
  const appliedSavedAddressRef = useRef(false)
  useEffect(() => {
    if (appliedSavedAddressRef.current) return
    if (!buyerInfo.isHydrated || savedAddressesLoading) return
    appliedSavedAddressRef.current = true
    if (savedAddresses.length === 0) return

    const { department, city, address } = buyerInfo.data.shippingAddress
    const isPristine = !department && !city && !address
    if (!isPristine) return

    const defaultAddress = savedAddresses.find((a) => a.is_default) ?? savedAddresses[0]
    buyerInfo.applySavedAddress(defaultAddress)
  }, [buyerInfo, savedAddresses, savedAddressesLoading])

  // Se limpia el carrito justo antes de salir a Wompi — mismo punto en el
  // que se limpiaba antes de esta integración (entonces coincidía con "el
  // pedido ya se creó"; ahora coincide con "el intento de pago ya se
  // preparó y el cliente está por irse a pagar"). El resultado real del
  // pago se muestra en /carrito/retorno, no acá.
  function handleRedirecting() {
    clear()
    clearCheckoutStep()
  }

  if (isHydrated && items.length === 0) {
    return <EmptyCart />
  }

  // Validez propia de cada paso, reutilizando exactamente las mismas
  // validaciones que ya usa cada formulario (validateCheckoutBuyerInfo /
  // validateCheckoutShipping vía el hook) — nada se recalcula aparte.
  // El paso 1 (Pedido) no tiene validación propia: llegar al checkout ya
  // garantiza carrito no vacío (ver el return de EmptyCart arriba).
  const stepValid: Record<number, boolean> = {
    1: true,
    2: buyerInfo.isValid,
    3: deliveryMethod !== null && buyerInfo.isShippingValid,
    4: false, // sin paso posterior que dependa de esto; no se usa para gating
  }

  // Un paso es alcanzable si todos los anteriores ya son válidos — recorre
  // la cadena en vez de solo mirar el paso previo, así un paso no queda
  // "desbloqueado" por error si algún paso más atrás se invalida después
  // de haber sido completado (ej. el usuario vuelve y borra un campo).
  function isReachable(step: number): boolean {
    for (let s = 1; s < step; s++) {
      if (!stepValid[s]) return false
    }
    return true
  }

  function stepStatus(step: number): CheckoutStepStatus {
    if (step === currentStep) return 'active'
    return stepValid[step] ? 'complete' : 'locked'
  }

  function goToStep(step: number) {
    if (isReachable(step)) setCurrentStep(step)
  }

  function handleContinuePedido() {
    setCurrentStep(2)
  }

  function handleContinueBuyerInfo() {
    buyerInfo.markSubmitted()
    if (buyerInfo.isValid) {
      // No se espera (avanzar no depende de esto): sincronizar el perfil
      // es una comodidad aparte, nunca un requisito para continuar. Si
      // falla por documento duplicado, se avisa con un toast no bloqueante
      // — el pedido igual usa los datos del checkout, no los de profiles
      // (ver checkout_order_payload.ts).
      syncBuyerInfoToProfile(buyerInfo.data.customer).then((result) => {
        if (result.status === 'document_conflict') {
          showToast(result.message, 'error')
        }
      })
      setCurrentStep(3)
    }
  }

  function handleContinueDelivery() {
    buyerInfo.markShippingSubmitted()
    if (deliveryMethod !== null && buyerInfo.isShippingValid) {
      setCurrentStep(4)
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-6">Checkout</h1>

      <CheckoutStepsHeader
        steps={[1, 2, 3, 4].map((step) => ({
          step,
          label: STEP_TITLES[step - 1],
          status: stepStatus(step),
          clickable: isReachable(step),
          onSelect: () => goToStep(step),
        }))}
      />

      <div className="md:hidden mb-8">
        <Accordion
          title={
            <>
              Ver resumen del pedido · <span className="font-bold">${summary.total.toLocaleString('es-CO')}</span>
            </>
          }
        >
          <OrderSummarySidebar items={items} summary={summary} />
        </Accordion>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
        {/* Carrusel de un solo paso visible a la vez (no todos apilados en
            columna): solo se renderiza la tarjeta de currentStep. El
            estado de cada formulario vive en useCheckoutBuyerInfo/useCart,
            no en estos componentes, así que cambiar cuál se renderiza no
            pierde nada ya ingresado. */}
        <div className="md:col-span-2">
          {currentStep === 1 && (
            <CheckoutStepCard step={1} title={STEP_TITLES[0]} status={stepStatus(1)}>
              <CheckoutSummaryStep
                items={items}
                summary={summary}
                onChangeQuantity={setQuantity}
                onRemove={removeItem}
                onContinue={handleContinuePedido}
              />
            </CheckoutStepCard>
          )}

          {currentStep === 2 && (
            <CheckoutStepCard step={2} title={STEP_TITLES[1]} status={stepStatus(2)}>
              <BuyerInfoForm
                data={buyerInfo.data}
                errors={buyerInfo.errors}
                touched={buyerInfo.touched}
                submitted={buyerInfo.submitted}
                setCustomerField={buyerInfo.setCustomerField}
                setDocumentType={buyerInfo.setDocumentType}
                setAgeConfirmed={buyerInfo.setAgeConfirmed}
                setHabeasDataAccepted={buyerInfo.setHabeasDataAccepted}
                handleBlur={buyerInfo.handleBlur}
                onContinue={handleContinueBuyerInfo}
              />
            </CheckoutStepCard>
          )}

          {currentStep === 3 && (
            <CheckoutStepCard step={3} title={STEP_TITLES[2]} status={stepStatus(3)}>
              <DeliveryMethodStep
                value={deliveryMethod}
                onChange={setDeliveryMethod}
                address={buyerInfo.data.shippingAddress}
                setAddressField={buyerInfo.setAddressField}
                setDepartment={buyerInfo.setDepartment}
                recipient={buyerInfo.data.recipient}
                setRecipientName={buyerInfo.setRecipientName}
                setRecipientDocumentType={buyerInfo.setRecipientDocumentType}
                setRecipientDocumentNumber={buyerInfo.setRecipientDocumentNumber}
                notes={buyerInfo.data.notes}
                setNotes={buyerInfo.setNotes}
                errors={buyerInfo.shippingErrors}
                touched={buyerInfo.touched}
                submitted={buyerInfo.shippingSubmitted}
                handleBlur={buyerInfo.handleBlur}
                onContinue={handleContinueDelivery}
                savedAddresses={savedAddresses}
                onSelectSavedAddress={buyerInfo.applySavedAddress}
                // Solo se afirma "no autenticado" una vez useSavedAddresses
                // termina de resolver getUser() — evita un flash del aviso
                // de login para alguien que sí tiene sesión mientras carga.
                showLoginPrompt={!savedAddressesLoading && !isAuthenticated}
              />
            </CheckoutStepCard>
          )}

          {currentStep === 4 && (
            <CheckoutStepCard step={4} title={STEP_TITLES[3]} status={stepStatus(4)}>
              <PaymentMethodStep
                buyerInfo={buyerInfo.data}
                items={items}
                onRedirecting={handleRedirecting}
              />
            </CheckoutStepCard>
          )}
        </div>

        <div className="hidden md:block md:col-span-1">
          <div className="bg-gray-50 dark:bg-gray-800 rounded-2xl p-6 sticky top-6">
            <OrderSummarySidebar items={items} summary={summary} />
          </div>
        </div>
      </div>
    </div>
  )
}
