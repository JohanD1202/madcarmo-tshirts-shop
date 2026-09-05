'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCart } from '@/contexts/CartContext'
import { useToast } from '@/contexts/ToastContext'
import { useCheckoutBuyerInfo } from '@/hooks/useCheckoutBuyerInfo'
import { useSavedAddresses } from '@/hooks/useSavedAddresses'
import { useCheckoutProfileAutofill } from '@/hooks/useCheckoutProfileAutofill'
import { useDiscountCode } from '@/hooks/useDiscountCode'
import { computeCheckoutSummary, computeRecipientName } from '@/lib/checkout/checkout_utils'
import { syncBuyerInfoToProfile } from '@/lib/checkout/checkout_profile_sync'
import { loadCheckoutStep, saveCheckoutStep, clearCheckoutStep } from '@/lib/checkout/checkout_step_storage'
import {
  markPendingAddressSaveIntent,
  hasPendingAddressSaveIntent,
  clearPendingAddressSaveIntent,
} from '@/lib/checkout/checkout_address_intent_storage'
import { addAddressAction } from '@/lib/actions/account_actions'
import { subscribeNewsletterFromCheckoutAction } from '@/lib/actions/newsletter_actions'
import { cartItemToGa4Item, pushBeginCheckout, pushViewCart } from '@/lib/analytics/ga4_dataclayer'
import { getGa4Identity } from '@/lib/analytics/ga4_identity'
import type { Address } from '@/types/database'
import type { CheckoutDeliveryMethod, CheckoutStepStatus } from '@/types/checkout'
import EmptyCart from '@/components/cart/EmptyCart'
import CartLoading from '@/components/cart/CartLoading'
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

  // Warm-up de la identidad GA4 (medición): se dispara sin esperar (no
  // bloquea el render del carrito) apenas se monta el checkout, para que
  // cuando el comprador llegue al Paso 4 y haga click en "Pagar" la
  // captura casi siempre ya esté resuelta (ver getGa4Identity, memoizada,
  // y PaymentMethodStep.tsx, que la vuelve a pedir ahí).
  useEffect(() => {
    void getGa4Identity()
  }, [])

  const router = useRouter()
  const buyerInfo = useCheckoutBuyerInfo()
  const { addresses: savedAddresses, isLoading: savedAddressesLoading, isAuthenticated } = useSavedAddresses()
  const profileAutofill = useCheckoutProfileAutofill()
  // 'standard' por defecto: hoy es el único método de entrega que existe
  // (ver DELIVERY_OPTIONS en DeliveryMethodStep), así que obligar a un
  // click extra sobre un radio de una sola opción no aporta nada.
  const [deliveryMethod, setDeliveryMethod] = useState<CheckoutDeliveryMethod | null>('standard')
  const [currentStep, setCurrentStep] = useState(1)
  // Id de la dirección guardada reflejada en el selector "Usar otra
  // dirección" de DeliveryMethodStep — null mientras ninguna está aplicada
  // (ver requisito "sin predeterminada, no autocompletar ninguna").
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState<string | null>(null)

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

  // Estado del cupón de descuento — UNA sola instancia para todo el
  // checkout (ver comentario de useDiscountCode.ts): CheckoutTotals se
  // renderiza varias veces a la vez (sidebar desktop + acordeón mobile +
  // paso 1), y todas deben reflejar el mismo cupón aplicado.
  const discountCode = useDiscountCode()
  // La ciudad de envío alimenta el cálculo de envío (ver computeCheckoutSummary
  // -> lib/shipping): recalcula solo, sin efectos, al cambiarla en el paso 3.
  const shippingCity = buyerInfo.data.shippingAddress.city
  const summary = useMemo(
    () => computeCheckoutSummary(items, discountCode.applied, shippingCity),
    [items, discountCode.applied, shippingCity]
  )

  // view_cart (medición GA4) — EXCLUSIVAMENTE el Paso 1 de /carrito (nunca
  // el CartDrawer), una sola vez por instancia de esta página. El guard
  // depende solo de `isHydrated` (nunca de `currentStep`): si el comprador
  // navega Paso 1 -> Paso 2 -> Paso 1 dentro del mismo montaje, NO se
  // vuelve a disparar; si la página carga directo en un paso >= 2 (sesión
  // de checkout restaurada, ver stepHydratedRef más arriba), currentStep ya
  // refleja eso en el momento en que este efecto corre y simplemente no
  // dispara nada.
  const viewCartFiredRef = useRef(false)
  useEffect(() => {
    if (viewCartFiredRef.current) return
    if (!isHydrated) return
    viewCartFiredRef.current = true

    if (currentStep === 1 && items.length > 0) {
      pushViewCart(items.map((item) => cartItemToGa4Item(item)), summary.total)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debe evaluarse una sola vez, apenas el carrito hidrata (ver viewCartFiredRef); currentStep/items/summary se leen tal como están en ESE momento, a propósito.
  }, [isHydrated])

  // Autocompleta el paso de envío UNA sola vez con la dirección
  // predeterminada apenas ambas fuentes de datos están listas.
  // `appliedRef` evita que se repita en renders posteriores; el chequeo de
  // "pristine" evita pisar datos que el usuario ya haya escrito a mano o
  // que ya venían guardados en localStorage de una sesión de checkout
  // anterior (ver checkout_storage.ts).
  //
  // Con VARIAS direcciones guardadas y NINGUNA marcada como predeterminada
  // no se autocompleta nada (a diferencia de antes, que caía a
  // savedAddresses[0], la más reciente): el comprador debe elegir
  // explícitamente desde "Usar otra dirección" (ver requisito "sin
  // predeterminada, no autocompletar ninguna" — DeliveryMethodStep ya
  // muestra el selector con el placeholder en ese caso). Con EXACTAMENTE
  // una dirección sí se autocompleta sola (nada entre qué elegir, y el
  // selector ni siquiera se renderiza con menos de 2 — ver
  // DeliveryMethodStep.tsx).
  const appliedSavedAddressRef = useRef(false)
  useEffect(() => {
    if (appliedSavedAddressRef.current) return
    if (!buyerInfo.isHydrated || savedAddressesLoading) return
    appliedSavedAddressRef.current = true
    if (savedAddresses.length === 0) return

    const { department, city, address } = buyerInfo.data.shippingAddress
    const isPristine = !department && !city && !address
    if (!isPristine) return

    const defaultAddress = savedAddresses.find((a) => a.is_default) ?? (savedAddresses.length === 1 ? savedAddresses[0] : undefined)
    if (!defaultAddress) return

    // setSelectedSavedAddressId (useState directo) diferido a un microtask
    // — nunca síncrono en el cuerpo del efecto, ver react-hooks/set-state-in-effect
    // (setState solo dentro de un callback async).
    queueMicrotask(() => {
      buyerInfo.applySavedAddress(defaultAddress)
      setSelectedSavedAddressId(defaultAddress.id)
    })
  }, [buyerInfo, savedAddresses, savedAddressesLoading])

  // Autocompleta el paso 2 (Información del cliente) UNA sola vez con los
  // Datos personales guardados (Mi Cuenta, ver useCheckoutProfileAutofill)
  // — mismo patrón "pristine + ref de una sola vez" que el efecto de
  // dirección de arriba, nunca pisa datos ya tipeados a mano o ya
  // guardados en localStorage de una sesión de checkout anterior.
  // Último correo ya enviado a la suscripción del Newsletter en esta sesión
  // de checkout (ver subscribeNewsletterIfOptedIn más abajo).
  const newsletterSubscribedEmailRef = useRef<string | null>(null)

  const appliedProfileInfoRef = useRef(false)
  useEffect(() => {
    if (appliedProfileInfoRef.current) return
    if (!buyerInfo.isHydrated || !profileAutofill) return
    appliedProfileInfoRef.current = true

    const { firstName, lastName, phone, documentNumber } = buyerInfo.data.customer
    const isPristine = !firstName && !lastName && !phone && !documentNumber
    if (!isPristine) return

    buyerInfo.applyProfileInfo(profileAutofill)
  }, [buyerInfo, profileAutofill])

  // Autenticado sin ninguna dirección guardada + checkbox marcado ->
  // completa el guardado automático al volver de /login (ver
  // handleContinueDelivery para el disparo cuando YA estaba autenticado).
  // hasPendingAddressSaveIntent solo es true si ESTA página fue la que
  // redirigió a /login para esto (ver markPendingAddressSaveIntent) — sin
  // eso no hay forma de distinguir "recién autenticado para esto" de "ya
  // estaba autenticado de antes", y este efecto se dispararía en cualquier
  // carga normal del checkout. `addressSavedRef` evita un doble guardado
  // si además se llega a esta rama y a la de handleContinueDelivery en la
  // misma sesión de checkout.
  const addressSavedRef = useRef(false)
  function saveAddressForFutureIfNeeded() {
    if (addressSavedRef.current) return
    if (!buyerInfo.data.saveAddressForFuture) return
    if (!isAuthenticated || savedAddresses.length > 0) return
    addressSavedRef.current = true

    const formData = new FormData()
    formData.set('label', 'Dirección Guardada')
    formData.set('recipientName', buyerInfo.data.recipient.name)
    formData.set('department', buyerInfo.data.shippingAddress.department)
    formData.set('city', buyerInfo.data.shippingAddress.city)
    formData.set('address', buyerInfo.data.shippingAddress.address)
    formData.set('neighborhood', buyerInfo.data.shippingAddress.neighborhood)
    formData.set('complement', buyerInfo.data.shippingAddress.complement)
    formData.set('isDefault', 'true')

    addAddressAction({}, formData).then((result) => {
      if (result.error) showToast(result.error, 'error')
    })
  }

  useEffect(() => {
    if (savedAddressesLoading) return
    if (!hasPendingAddressSaveIntent()) return
    if (!isAuthenticated) return

    clearPendingAddressSaveIntent()
    saveAddressForFutureIfNeeded()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveAddressForFutureIfNeeded lee buyerInfo/savedAddresses ya cerrados en este render, no hace falta declararla como dependencia (no es estable entre renders, pero sus checks internos son idempotentes vía addressSavedRef).
  }, [isAuthenticated, savedAddressesLoading])

  // Se limpia el carrito justo antes de salir a Wompi — mismo punto en el
  // que se limpiaba antes de esta integración (entonces coincidía con "el
  // pedido ya se creó"; ahora coincide con "el intento de pago ya se
  // preparó y el cliente está por irse a pagar"). El resultado real del
  // pago se muestra en /carrito/retorno, no acá.
  function handleRedirecting() {
    clear()
    clearCheckoutStep()
  }

  // Fase 2: el carrito se hidrata desde el servidor (cart_get). Mientras
  // tanto se muestra un estado de carga en vez de un "carrito vacío" falso
  // o un resumen en $0.
  if (!isHydrated) {
    return <CartLoading />
  }

  if (items.length === 0) {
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
    // begin_checkout (medición GA4) — disparado DIRECTAMENTE acá, nunca
    // desde un efecto que observe currentStep: esto es la intención real
    // del comprador de avanzar del Paso 1 al Paso 2. Si vuelve al Paso 1 y
    // hace click en "Continuar" otra vez, es una nueva intención real —
    // generar un segundo begin_checkout en ese caso es correcto, no un
    // duplicado espurio.
    pushBeginCheckout(items.map((item) => cartItemToGa4Item(item)), summary.total)
    setCurrentStep(2)
  }

  // Newsletter (Paso 2, primer checkbox "Quiero recibir el boletín
  // informativo con promociones"). Se recuerda el último correo ya suscrito
  // en esta sesión de checkout para no repetir la llamada si el comprador
  // vuelve al paso 2 y pulsa "Continuar" otra vez (la suscripción es
  // idempotente igual, esto solo evita la llamada de red redundante). Si
  // cambia el correo, se vuelve a intentar.
  function subscribeNewsletterIfOptedIn() {
    if (!buyerInfo.data.newsletterOptIn) return
    const email = buyerInfo.data.customer.email.trim().toLowerCase()
    if (!email || newsletterSubscribedEmailRef.current === email) return
    newsletterSubscribedEmailRef.current = email
    // Sin await: suscribirse es un efecto secundario opcional, nunca un
    // requisito para avanzar. Un fallo se registra en el servidor y no se
    // le muestra al comprador (no es una acción que él haya "enviado").
    void subscribeNewsletterFromCheckoutAction(email, computeRecipientName(buyerInfo.data.customer))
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

      // Completa el paso 3 con lo que ya se capturó acá — "Teléfono de
      // envío" y "Documento del destinatario" (tipo + número) — cada uno
      // solo si sigue vacío (pristine, ver requisitos respectivos), nunca
      // pisando un valor que el comprador ya haya editado a mano si vuelve
      // a este paso. Ambos campos siguen siendo editables/obligatorios en
      // el paso 3 (ver DeliveryMethodStep.tsx), esto solo fija su valor
      // inicial.
      //
      // UNA sola llamada (applyStep3Defaults), nunca setters separados:
      // dos `setCheckoutBuyerInfo` seguidos parten del mismo `data` cerrado
      // en este render y se pisan entre sí — la segunda llamada reconstruye
      // su rama del estado desde el `data` de ANTES del primer cambio,
      // borrándolo. Esto era exactamente lo que le pasaba al teléfono de
      // envío al combinarlo con el autocompletado del documento del
      // destinatario (ver applyStep3Defaults en useCheckoutBuyerInfo.ts).
      buyerInfo.applyStep3Defaults()

      // Suscripción al Newsletter si marcó el checkbox — independiente del
      // pedido, no bloquea el avance al paso 3.
      subscribeNewsletterIfOptedIn()

      setCurrentStep(3)
    }
  }

  // Autenticado sin ninguna dirección guardada: dispara el guardado
  // automático acá mismo (ver requisito "al continuar con el checkout"),
  // sin pasar por /login. El caso "no autenticado" se resuelve ANTES de
  // llegar a esta función avanzando de paso — ver el guard de abajo.
  function handleContinueDelivery() {
    buyerInfo.markShippingSubmitted()
    if (deliveryMethod === null || !buyerInfo.isShippingValid) return

    if (buyerInfo.data.saveAddressForFuture && !isAuthenticated) {
      // El checkbox que pone saveAddressForFuture en true ya no se muestra
      // a invitados (ver showSaveAddressOption en el render de abajo), así
      // que en una sesión nueva esta rama no se alcanza — se deja como
      // guardia defensiva por si CheckoutBuyerInfo (localStorage) trae
      // saveAddressForFuture=true de una sesión de checkout previa a este
      // cambio. Nunca guarda nada antes de autenticarse. Marca la intención en
      // sessionStorage (ver checkout_address_intent_storage.ts) para que,
      // al volver YA autenticado, el efecto de arriba complete el guardado
      // sin necesidad de un segundo click en "Continuar" — y para que, si
      // el comprador decide NO autenticarse y vuelve por su cuenta, este
      // mismo checkout (carrito, paso, formulario) siga exactamente donde
      // lo dejó, gracias a CheckoutBuyerInfo (localStorage) y al paso
      // (sessionStorage), ninguno de los dos tocado por esta redirección.
      markPendingAddressSaveIntent()
      router.push(`/login?next=${encodeURIComponent('/carrito')}`)
      return
    }

    saveAddressForFutureIfNeeded()
    setCurrentStep(4)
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
          <OrderSummarySidebar items={items} summary={summary} discountCode={discountCode} customerEmail={buyerInfo.data.customer.email} />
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
                discountCode={discountCode}
                customerEmail={buyerInfo.data.customer.email}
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
                setNewsletterOptIn={buyerInfo.setNewsletterOptIn}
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
                onSelectSavedAddress={(selected: Address) => {
                  buyerInfo.applySavedAddress(selected)
                  setSelectedSavedAddressId(selected.id)
                }}
                selectedSavedAddressId={selectedSavedAddressId}
                onClearSavedAddress={() => {
                  buyerInfo.clearSavedAddress()
                  setSelectedSavedAddressId(null)
                }}
                // Solo se afirma "no autenticado" una vez useSavedAddresses
                // termina de resolver getUser() — evita un flash del aviso
                // de login para alguien que sí tiene sesión mientras carga.
                showLoginPrompt={!savedAddressesLoading && !isAuthenticated}
                // Mismo gating que showLoginPrompt (evita el flash), pero
                // solo para autenticados: reutiliza el mismo `isAuthenticated`
                // de arriba (no una condición paralela) para exigir sesión —
                // un invitado nunca ve este checkbox, sin importar
                // saveAddressForFuture/savedAddresses. Entre autenticados,
                // sigue viéndose solo sin ninguna dirección guardada todavía
                // (ver requisito "usuario autenticado sin direcciones
                // guardadas"): quien ya tiene direcciones las gestiona desde
                // Mi Cuenta → Direcciones.
                showSaveAddressOption={!savedAddressesLoading && isAuthenticated && savedAddresses.length === 0}
                saveAddressForFuture={buyerInfo.data.saveAddressForFuture}
                setSaveAddressForFuture={buyerInfo.setSaveAddressForFuture}
              />
            </CheckoutStepCard>
          )}

          {currentStep === 4 && (
            <CheckoutStepCard step={4} title={STEP_TITLES[3]} status={stepStatus(4)}>
              <PaymentMethodStep
                buyerInfo={buyerInfo.data}
                onRedirecting={handleRedirecting}
                discountCode={discountCode.applied?.code ?? null}
              />
            </CheckoutStepCard>
          )}
        </div>

        <div className="hidden md:block md:col-span-1">
          <div className="bg-gray-50 dark:bg-gray-800 rounded-2xl p-6 sticky top-6">
            <OrderSummarySidebar items={items} summary={summary} discountCode={discountCode} customerEmail={buyerInfo.data.customer.email} />
          </div>
        </div>
      </div>
    </div>
  )
}
