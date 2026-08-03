'use client'

import { useMemo, useState } from 'react'
import { useCart } from '@/contexts/CartContext'
import { useCheckoutBuyerInfo } from '@/hooks/useCheckoutBuyerInfo'
import { computeCheckoutSummary } from '@/lib/checkout/checkout_utils'
import { syncBuyerInfoToProfile } from '@/lib/checkout/checkout_profile_sync'
import type { CheckoutDeliveryMethod, CheckoutStepStatus } from '@/types/checkout'
import EmptyCart from '@/components/cart/EmptyCart'
import Accordion from '@/components/ui/Accordion'
import CheckoutStepCard from '@/components/checkout/CheckoutStepCard'
import CheckoutSummaryStep from '@/components/checkout/CheckoutSummaryStep'
import BuyerInfoForm from '@/components/checkout/BuyerInfoForm'
import DeliveryMethodStep from '@/components/checkout/DeliveryMethodStep'
import PaymentMethodStep from '@/components/checkout/PaymentMethodStep'
import OrderSummarySidebar from '@/components/checkout/OrderSummarySidebar'
import CheckoutSuccess from '@/components/checkout/CheckoutSuccess'
import CheckoutStepsHeader from '@/components/checkout/CheckoutStepsHeader'

export default function CarritoPage() {
  const { items, isHydrated, setQuantity, removeItem, clear } = useCart()
  const buyerInfo = useCheckoutBuyerInfo()
  const [deliveryMethod, setDeliveryMethod] = useState<CheckoutDeliveryMethod | null>(null)
  const [orderReference, setOrderReference] = useState<string | null>(null)

  const summary = useMemo(() => computeCheckoutSummary(items), [items])

  function handleOrderCreated(reference: string) {
    setOrderReference(reference)
    clear()
  }

  if (orderReference) {
    return <CheckoutSuccess reference={orderReference} />
  }

  if (isHydrated && items.length === 0) {
    return <EmptyCart />
  }

  function handleContinueBuyerInfo() {
    buyerInfo.markSubmitted()
    if (buyerInfo.isValid) {
      void syncBuyerInfoToProfile(buyerInfo.data.customer)
    }
  }

  const deliveryConfirmed = deliveryMethod !== null && buyerInfo.isShippingValid

  // Orden del flujo: 1) información personal, 2) resumen del pedido (sin
  // gating propio: solo lectura/edición de cantidades, siempre accesible),
  // 3) envío (gateado por 1), 4) pago (gateado por 3).
  const buyerStepStatus: CheckoutStepStatus = buyerInfo.isValid ? 'complete' : 'active'
  const summaryStatus: CheckoutStepStatus = 'complete'
  const deliveryStepStatus: CheckoutStepStatus = !buyerInfo.isValid ? 'locked' : deliveryConfirmed ? 'complete' : 'active'
  const paymentStepStatus: CheckoutStepStatus = !deliveryConfirmed ? 'locked' : 'active'

  return (
    <div className="max-w-6xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-6">Checkout</h1>

      <CheckoutStepsHeader
        steps={[
          { step: 1, label: 'Información personal', status: buyerStepStatus },
          { step: 2, label: 'Resumen del pedido', status: summaryStatus },
          { step: 3, label: 'Envío', status: deliveryStepStatus },
          { step: 4, label: 'Pago', status: paymentStepStatus },
        ]}
      />

      <div className="md:hidden mb-8">
        <Accordion title={`Ver resumen del pedido · $${summary.total.toLocaleString('es-CO')}`}>
          <OrderSummarySidebar items={items} summary={summary} />
        </Accordion>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
        <div className="md:col-span-2 flex flex-col gap-6">
          <CheckoutStepCard step={1} title="Información personal" status={buyerStepStatus}>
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

          <CheckoutStepCard step={2} title="Resumen del pedido" status={summaryStatus}>
            <CheckoutSummaryStep
              items={items}
              summary={summary}
              onChangeQuantity={setQuantity}
              onRemove={removeItem}
            />
          </CheckoutStepCard>

          <CheckoutStepCard
            step={3}
            title="Envío"
            status={deliveryStepStatus}
            lockedMessage="Completa tu información personal para continuar."
          >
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
              onContinue={buyerInfo.markShippingSubmitted}
            />
          </CheckoutStepCard>

          <CheckoutStepCard
            step={4}
            title="Pago"
            status={paymentStepStatus}
            lockedMessage="Completa el envío para continuar."
          >
            <PaymentMethodStep
              buyerInfo={buyerInfo.data}
              items={items}
              summary={summary}
              onOrderCreated={handleOrderCreated}
            />
          </CheckoutStepCard>
        </div>

        <div className="hidden md:block md:col-span-1">
          <div className="bg-gray-50 rounded-2xl p-6 sticky top-6">
            <OrderSummarySidebar items={items} summary={summary} />
          </div>
        </div>
      </div>
    </div>
  )
}
